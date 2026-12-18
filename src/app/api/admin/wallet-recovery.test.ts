import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  verifyRecoveryPassphrase,
  encryptWalletRecovery,
  hashRecoveryPassphrase,
} from "@/lib/server/wallet-recovery";

const mocks = vi.hoisted(() => ({
  getSessionWallet: vi.fn(),
  userFindUnique: vi.fn(),
  settingFindUnique: vi.fn(),
  transaction: vi.fn(),
  settingUpsert: vi.fn(),
  settingCreate: vi.fn(),
  settingDelete: vi.fn(),
  settingUpdate: vi.fn(),
  settingDeleteMany: vi.fn(),
  recoveryBackupFindUnique: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.userFindUnique },
    platformSetting: {
      findUnique: mocks.settingFindUnique,
      upsert: mocks.settingUpsert,
      create: mocks.settingCreate,
      delete: mocks.settingDelete,
      update: mocks.settingUpdate,
      deleteMany: mocks.settingDeleteMany,
    },
    $transaction: mocks.transaction,
    walletRecoveryBackup: { findUnique: mocks.recoveryBackupFindUnique },
    auditLog: { create: mocks.auditCreate },
  },
}));
vi.mock("@/lib/session", () => ({ getSessionWallet: mocks.getSessionWallet }));

import { POST as revealWalletRecovery } from "./wallets/[walletId]/recovery/route";
import { POST as manageRecoveryPassphrase } from "./recovery-passphrase/route";

const adminWalletId = "a".repeat(64);
const targetWalletId = "b".repeat(64);
const passphrase = "a-secure-admin-recovery-passphrase-for-tests";
const phrase = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

function request(walletId: string, recoveryPassphrase = passphrase): NextRequest {
  return new NextRequest(`http://localhost/api/admin/wallets/${walletId}/recovery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passphrase: recoveryPassphrase }),
  });
}

function setupRequest(action: "start" | "confirm", recoveryPassphrase?: string): NextRequest {
  return new NextRequest("http://localhost/api/admin/recovery-passphrase", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...(recoveryPassphrase ? { passphrase: recoveryPassphrase } : {}) }),
  });
}

afterEach(() => {
  vi.clearAllMocks();
  delete process.env.WALLET_BACKUP_ENCRYPTION_KEY;
});

describe("admin server recovery", () => {
  it("denies non-admin sessions before reading recovery backups", async () => {
    mocks.getSessionWallet.mockResolvedValue("user-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "USER" });

    const response = await revealWalletRecovery(
      request(targetWalletId),
      { params: Promise.resolve({ walletId: targetWalletId }) },
    );

    expect(response.status).toBe(403);
    expect(mocks.recoveryBackupFindUnique).not.toHaveBeenCalled();
  });

  it("requires the configured admin recovery passphrase", async () => {
    mocks.getSessionWallet.mockResolvedValue(adminWalletId);
    mocks.userFindUnique.mockResolvedValue({ role: "ADMIN" });
    mocks.settingFindUnique.mockResolvedValue({ value: hashRecoveryPassphrase(passphrase) });

    const response = await revealWalletRecovery(
      request(targetWalletId, `${passphrase}-wrong`),
      { params: Promise.resolve({ walletId: targetWalletId }) },
    );

    expect(response.status).toBe(403);
    expect(mocks.recoveryBackupFindUnique).not.toHaveBeenCalled();
  });

  it("generates a one-time passphrase and persists only its verifier", async () => {
    process.env.WALLET_BACKUP_ENCRYPTION_KEY = "44".repeat(32);
    const txSettings = {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({}),
    };
    const txAuditCreate = vi.fn().mockResolvedValue({});
    mocks.getSessionWallet.mockResolvedValue(adminWalletId);
    mocks.userFindUnique.mockResolvedValue({ role: "ADMIN" });
    mocks.transaction.mockImplementation(
      (callback: (transaction: {
        platformSetting: typeof txSettings;
        auditLog: { create: typeof txAuditCreate };
      }) => unknown) => callback({ platformSetting: txSettings, auditLog: { create: txAuditCreate } }),
    );

    const response = await manageRecoveryPassphrase(setupRequest("start"));
    const generated = (await response.json()).passphrase as string;
    const storedHash = txSettings.upsert.mock.calls[0][0].create.value as string;

    expect(response.status).toBe(200);
    expect(generated).toHaveLength(43);
    expect(storedHash).not.toContain(generated);
    expect(verifyRecoveryPassphrase(generated, storedHash)).toBe(true);
    expect(txAuditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: "ADMIN_RECOVERY_PASSPHRASE_SETUP" }),
    }));
  });

  it("confirms the generated passphrase atomically before enabling recovery", async () => {
    process.env.WALLET_BACKUP_ENCRYPTION_KEY = "55".repeat(32);
    const pendingHash = hashRecoveryPassphrase(passphrase);
    const txSettings = {
      findUnique: vi.fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ value: pendingHash }),
      create: vi.fn().mockResolvedValue({}),
      delete: vi.fn().mockResolvedValue({}),
    };
    const txAuditCreate = vi.fn().mockResolvedValue({});
    mocks.getSessionWallet.mockResolvedValue(adminWalletId);
    mocks.userFindUnique.mockResolvedValue({ role: "ADMIN" });
    mocks.transaction.mockImplementation(
      (callback: (transaction: {
        platformSetting: typeof txSettings;
        auditLog: { create: typeof txAuditCreate };
      }) => unknown) => callback({ platformSetting: txSettings, auditLog: { create: txAuditCreate } }),
    );

    const response = await manageRecoveryPassphrase(setupRequest("confirm", passphrase));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ configured: true });
    expect(txSettings.create).toHaveBeenCalledWith({
      data: { key: "admin_recovery_passphrase_hash", value: pendingHash },
    });
    expect(txSettings.delete).toHaveBeenCalledWith({
      where: { key: "admin_recovery_passphrase_pending" },
    });
    expect(txAuditCreate).toHaveBeenCalled();
  });

  it("reveals a backup only to an admin and audits access without logging the phrase", async () => {
    process.env.WALLET_BACKUP_ENCRYPTION_KEY = "33".repeat(32);
    mocks.getSessionWallet.mockResolvedValue(adminWalletId);
    mocks.userFindUnique
      .mockResolvedValueOnce({ walletId: adminWalletId, role: "ADMIN" })
      .mockResolvedValueOnce({ role: "USER" });
    mocks.settingFindUnique.mockResolvedValue({ value: hashRecoveryPassphrase(passphrase) });
    mocks.recoveryBackupFindUnique.mockResolvedValue({
      walletId: targetWalletId,
      ...encryptWalletRecovery(targetWalletId, phrase),
    });
    mocks.auditCreate.mockResolvedValue({});

    const response = await revealWalletRecovery(
      request(targetWalletId),
      { params: Promise.resolve({ walletId: targetWalletId }) },
    );

    expect(response.status).toBe(200);
    expect((await response.json()).mnemonic).toBe(phrase);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        action: "ADMIN_WALLET_RECOVERY_PHRASE_VIEWED",
        meta: { targetWalletId },
      }),
    }));
    expect(JSON.stringify(mocks.auditCreate.mock.calls)).not.toContain(phrase);
  });
});
