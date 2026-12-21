import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Wallet } from "ethers";
import { deriveWallet } from "@/lib/crypto/derivation";

const mocks = vi.hoisted(() => ({
  challengeFindUnique: vi.fn(),
  challengeUpdateMany: vi.fn(),
  userUpsert: vi.fn(),
  walletUpsert: vi.fn(),
  recoveryBackupUpsert: vi.fn(),
  sessionCreate: vi.fn(),
  createSession: vi.fn(),
  tokenHash: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    challenge: { findUnique: mocks.challengeFindUnique, updateMany: mocks.challengeUpdateMany },
    user: { upsert: mocks.userUpsert },
    wallet: { upsert: mocks.walletUpsert },
    walletRecoveryBackup: { upsert: mocks.recoveryBackupUpsert },
    session: { create: mocks.sessionCreate },
  },
}));
vi.mock("@/lib/session", () => ({
  createSession: mocks.createSession,
  tokenHash: mocks.tokenHash,
}));

import { POST as verifyWallet } from "./verify/route";

const phrase = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

function request(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/auth/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function signedRequest(signingPhrase: string, recoveryPhrase = signingPhrase) {
  const keys = await deriveWallet(signingPhrase);
  const challengeData = {
    address: keys.eth.address,
    nonce: "test-nonce",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
  const message = JSON.stringify(challengeData);
  const signature = await new Wallet(keys.eth.privateKey).signMessage(message);
  mocks.challengeFindUnique.mockResolvedValue({
    nonce: challengeData.nonce,
    address: challengeData.address,
    used: false,
    expiresAt: new Date(Date.now() + 60_000),
  });
  return request({
    message,
    signature,
    recoveryPhrase,
    wallets: {
      ETH: keys.eth.address,
      CRO: keys.cro.address,
      BTC: keys.btc.address,
      SOL: keys.sol.address,
      TRX: keys.trx.address,
      DOGE: keys.doge.address,
      LTC: keys.ltc.address,
      XRP: keys.xrp.address,
      publicKeys: {
        ETH: keys.eth.publicKey,
        CRO: keys.cro.publicKey,
        BNB: keys.bnb.publicKey,
        BTC: keys.btc.publicKey,
        SOL: keys.sol.publicKey,
        TRX: keys.trx.publicKey,
        DOGE: keys.doge.publicKey,
        LTC: keys.ltc.publicKey,
        XRP: keys.xrp.publicKey,
      },
    },
  });
}

afterEach(() => {
  vi.clearAllMocks();
  delete process.env.WALLET_BACKUP_ENCRYPTION_KEY;
});

describe("wallet recovery backup on authentication", () => {
  it("persists only authenticated ciphertext after verifying the phrase matches the signed wallets", async () => {
    process.env.WALLET_BACKUP_ENCRYPTION_KEY = "22".repeat(32);
    mocks.challengeUpdateMany.mockResolvedValue({ count: 1 });
    mocks.userUpsert.mockResolvedValue({});
    mocks.walletUpsert.mockResolvedValue({});
    mocks.recoveryBackupUpsert.mockResolvedValue({});
    mocks.createSession.mockResolvedValue("session-token");
    mocks.tokenHash.mockReturnValue("session-token-hash");
    mocks.sessionCreate.mockResolvedValue({});

    const response = await verifyWallet(await signedRequest(phrase));

    expect(response.status).toBe(200);
    expect(mocks.recoveryBackupUpsert).toHaveBeenCalledTimes(1);
    const persistedBackup = mocks.recoveryBackupUpsert.mock.calls[0][0];
    expect(persistedBackup.create.ciphertext).not.toContain("abandon");
    expect(persistedBackup.create).toEqual(expect.objectContaining({
      iv: expect.any(String),
      authTag: expect.any(String),
    }));
    expect(JSON.stringify(persistedBackup)).not.toContain(phrase);
  }, 30_000);

  it("rejects a recovery phrase that does not derive the signed wallet", async () => {
    process.env.WALLET_BACKUP_ENCRYPTION_KEY = "22".repeat(32);
    const otherPhrase = "legal winner thank year wave sausage worth useful legal winner thank yellow";

    const response = await verifyWallet(await signedRequest(phrase, otherPhrase));

    expect(response.status).toBe(401);
    expect(mocks.challengeUpdateMany).not.toHaveBeenCalled();
    expect(mocks.recoveryBackupUpsert).not.toHaveBeenCalled();
  }, 30_000);

  it("does not consume the challenge if the server encryption key is missing", async () => {
    const response = await verifyWallet(await signedRequest(phrase));

    expect(response.status).toBe(503);
    expect(mocks.challengeUpdateMany).not.toHaveBeenCalled();
  }, 30_000);
});
