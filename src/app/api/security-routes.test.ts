import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionWallet: vi.fn(),
  userFindUnique: vi.fn(),
  walletFindUnique: vi.fn(),
  walletUpdate: vi.fn(),
  auditCreate: vi.fn(),
  submitLedgerTransaction: vi.fn(),
  verifySenderSignature: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.userFindUnique },
    wallet: { findUnique: mocks.walletFindUnique, update: mocks.walletUpdate },
    auditLog: { create: mocks.auditCreate },
  },
}));
vi.mock("@/lib/session", () => ({ getSessionWallet: mocks.getSessionWallet }));
vi.mock("@/lib/ledger-engine", () => ({
  submitLedgerTransaction: mocks.submitLedgerTransaction,
}));
vi.mock("@/lib/ledger", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ledger")>();
  return { ...actual, verifySenderSignature: mocks.verifySenderSignature };
});

import { POST as freezeWallet } from "./admin/freeze/route";
import { GET as adminOverview } from "./admin/overview/route";
import { POST as claimFaucet } from "./faucet/claim/route";
import { POST as submitTransfer } from "./transfers/submit/route";

function request(path: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function transferBody(chain: string, asset = chain) {
  return {
    payload: {
      network: "ult-demo-1",
      chain,
      from: `${chain}-sender`,
      to: `${chain}-recipient`,
      asset,
      amountBase: chain === "BTC" ? "100000" : chain === "SOL" ? "100000" : "1000000",
      feeBase: chain === "BTC" ? "2000" : chain === "SOL" ? "5000000" : "0",
      nonce: 1,
      ts: new Date().toISOString(),
    },
    signature: "test-signature",
    idempotencyKey: `${chain.toLowerCase()}-send-1`,
    amount: chain === "BTC" ? "0.001" : chain === "SOL" ? "0.0001" : "1",
  };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("protected API routes", () => {
  it("denies unauthenticated admin wallet changes", async () => {
    mocks.getSessionWallet.mockResolvedValue(null);

    const response = await freezeWallet(request("/api/admin/freeze", {
      address: "demo-address",
      frozen: true,
    }));

    expect(response.status).toBe(403);
    expect(mocks.walletUpdate).not.toHaveBeenCalled();
  });

  it("allows an authenticated admin to freeze a wallet and records the action", async () => {
    mocks.getSessionWallet.mockResolvedValue("admin-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "ADMIN" });
    mocks.walletUpdate.mockResolvedValue({ address: "demo-address", frozen: true });
    mocks.auditCreate.mockResolvedValue({});

    const response = await freezeWallet(request("/api/admin/freeze", {
      address: "demo-address",
      frozen: true,
    }));

    expect(response.status).toBe(200);
    expect((await response.json()).wallet.frozen).toBe(true);
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: "ADMIN_FREEZE" }),
    }));
  });

  it("does not grant SUPPORT access to the admin overview", async () => {
    mocks.getSessionWallet.mockResolvedValue("support-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "SUPPORT" });

    const response = await adminOverview();

    expect(response.status).toBe(403);
  });

  it("keeps the user faucet disabled", async () => {
    const response = await claimFaucet();

    expect(response.status).toBe(403);
    expect((await response.json()).error).toMatch(/only through the admin console/i);
  });

  it("rejects transfer submissions without a wallet session", async () => {
    mocks.getSessionWallet.mockResolvedValue(null);

    const response = await submitTransfer(request("/api/transfers/submit", transferBody("BTC")));

    expect(response.status).toBe(401);
    expect(mocks.submitLedgerTransaction).not.toHaveBeenCalled();
  });

  it.each([
    ["ETH", "USDT_SOL"],
    ["SOL", "USDT_BNB"],
    ["BNB", "USDT_TRON"],
    ["TRON", "USDT_ETH"],
  ])("rejects %s transfers submitted with the %s asset", async (chain, asset) => {
    mocks.getSessionWallet.mockResolvedValue("sender-wallet");

    const response = await submitTransfer(
      request("/api/transfers/submit", transferBody(chain, asset)),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("Asset and network do not match");
    expect(mocks.walletFindUnique).not.toHaveBeenCalled();
    expect(mocks.submitLedgerTransaction).not.toHaveBeenCalled();
  });

  it("rejects tampered payload signatures before ledger submission", async () => {
    mocks.getSessionWallet.mockResolvedValue("sender-wallet");
    mocks.walletFindUnique
      .mockResolvedValueOnce({ address: "BTC-sender", walletId: "sender-wallet", chain: "BTC", frozen: false, publicKey: "btc-key" })
      .mockResolvedValueOnce({ address: "BTC-recipient", walletId: "recipient-wallet", frozen: false, publicKey: "recipient-key" });
    mocks.verifySenderSignature.mockReturnValue(false);

    const response = await submitTransfer(request("/api/transfers/submit", transferBody("BTC")));

    expect(response.status).toBe(401);
    expect(mocks.submitLedgerTransaction).not.toHaveBeenCalled();
  });

  it("rejects a replayed nonce without writing an audit success", async () => {
    mocks.getSessionWallet.mockResolvedValue("sender-wallet");
    mocks.walletFindUnique
      .mockResolvedValueOnce({ address: "BTC-sender", walletId: "sender-wallet", chain: "BTC", frozen: false, publicKey: "btc-key" })
      .mockResolvedValueOnce({ address: "BTC-recipient", walletId: "recipient-wallet", frozen: false, publicKey: "recipient-key" });
    mocks.verifySenderSignature.mockReturnValue(true);
    mocks.submitLedgerTransaction.mockRejectedValue(new Error("Nonce replay rejected"));

    const response = await submitTransfer(request("/api/transfers/submit", transferBody("BTC")));

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("Nonce replay rejected");
    expect(mocks.auditCreate).not.toHaveBeenCalled();
  });

  it.each(["sender", "recipient"] as const)("rejects transfers when the %s wallet is frozen", async (frozenWallet) => {
    mocks.getSessionWallet.mockResolvedValue("sender-wallet");
    mocks.walletFindUnique
      .mockResolvedValueOnce({
        address: "BTC-sender",
        walletId: "sender-wallet",
        chain: "BTC",
        frozen: frozenWallet === "sender",
        publicKey: "btc-key",
      })
      .mockResolvedValueOnce({
        address: "BTC-recipient",
        walletId: "recipient-wallet",
        frozen: frozenWallet === "recipient",
        publicKey: "recipient-key",
      });

    const response = await submitTransfer(request("/api/transfers/submit", transferBody("BTC")));

    expect(response.status).toBe(403);
    expect(mocks.verifySenderSignature).not.toHaveBeenCalled();
    expect(mocks.submitLedgerTransaction).not.toHaveBeenCalled();
  });

  it.each(["BTC", "SOL"] as const)("accepts a verified %s transfer into the ledger", async (chain) => {
    mocks.getSessionWallet.mockResolvedValue("sender-wallet");
    mocks.walletFindUnique
      .mockResolvedValueOnce({ address: `${chain}-sender`, walletId: "sender-wallet", chain, frozen: false, publicKey: "sender-key" })
      .mockResolvedValueOnce({ address: `${chain}-recipient`, walletId: "recipient-wallet", frozen: false, publicKey: "recipient-key" });
    mocks.verifySenderSignature.mockReturnValue(true);
    mocks.submitLedgerTransaction.mockResolvedValue({ simHash: `sim_${"a".repeat(64)}`, nonce: 1 });
    mocks.auditCreate.mockResolvedValue({});

    const response = await submitTransfer(request("/api/transfers/submit", transferBody(chain)));

    expect(response.status).toBe(200);
    expect(mocks.submitLedgerTransaction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        payload: expect.objectContaining({ chain, asset: chain }),
        type: "TRANSFER",
      }),
    );
  });
});
