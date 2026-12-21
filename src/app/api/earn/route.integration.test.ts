import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import { Wallet } from "ethers";
import { createMnemonic, deriveWallet } from "@/lib/crypto/derivation";
import { canonicalPayload, type SignedPayload } from "@/lib/ledger";
import { NETWORK } from "@/lib/constants";
import type { Asset } from "@/lib/constants";

const mocks = vi.hoisted(() => ({ getSessionWallet: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionWallet: mocks.getSessionWallet }));

import { GET, POST } from "./route";

const prisma = new PrismaClient();
const runId = randomUUID();
const fixturePrefix = `earn-integration:${runId}:`;
const asset: Asset = "USDC";
const userDepositBase = "10000000";
let wallet: Awaited<ReturnType<typeof deriveWallet>>;
let userAccountId: string;
let poolAccountId: string;
let treasuryAccountId: string;
let positionId: string;

async function ensureAccount(kind: "USER" | "GENESIS_SUPPLY" | "EARN_POOL" | "ADMIN_TREASURY", walletId?: string) {
  const account = await prisma.account.findFirst({
    where: { kind, asset, walletId: walletId ?? null },
  });
  return account ?? prisma.account.create({
    data: { kind, asset, ...(walletId ? { walletId } : {}) },
  });
}

async function signedRequest(input: {
  action: "DEPOSIT" | "WITHDRAW" | "CLAIM";
  amountBase: string;
  nonce: number;
  positionId?: string;
}) {
  const target = input.action === "DEPOSIT" ? "ULT_EARN_POOL" :
    input.action === "WITHDRAW" ? "ULT_EARN_WITHDRAWAL" : "ULT_EARN_REWARDS";
  const payload: SignedPayload = {
    network: NETWORK,
    chain: "ETH",
    from: wallet.eth.address,
    to: target,
    asset,
    amountBase: input.amountBase,
    feeBase: "0",
    nonce: input.nonce,
    ts: new Date().toISOString(),
    earn: {
      action: input.action,
      ...(input.positionId ? { positionId: input.positionId } : {}),
      asset,
      amountBase: input.amountBase,
    },
  };
  const signature = await new Wallet(wallet.eth.privateKey).signMessage(canonicalPayload(payload));
  return new NextRequest("http://localhost/api/earn", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload, signature }),
  });
}

async function readBalance(accountId: string) {
  const entries = await prisma.journalEntry.findMany({
    where: { accountId, asset },
    select: { amountBase: true },
  });
  return entries.reduce((sum, entry) => sum + BigInt(entry.amountBase), 0n);
}

describe("Earn API database integration", () => {
  beforeAll(async () => {
    wallet = await deriveWallet(createMnemonic());
    await prisma.user.create({ data: { walletId: wallet.walletId } });
    await prisma.wallet.create({
      data: {
        walletId: wallet.walletId,
        chain: "ETH",
        address: wallet.eth.address,
        derivationPath: wallet.eth.path,
        publicKey: wallet.eth.publicKey,
      },
    });
    userAccountId = (await ensureAccount("USER", wallet.walletId)).id;
    const genesisAccount = await ensureAccount("GENESIS_SUPPLY");
    poolAccountId = (await ensureAccount("EARN_POOL")).id;
    treasuryAccountId = (await ensureAccount("ADMIN_TREASURY")).id;
    const funding = await prisma.transaction.create({
      data: {
        simHash: `earn-fixture-${runId}`,
        type: "FAUCET",
        from: `earn-fixture:${runId}`,
        to: wallet.eth.address,
        asset,
        amountBase: userDepositBase,
        feeBase: "0",
        nonce: 0,
        status: "CONFIRMED",
        signedPayload: "{}",
        signature: "test-fixture",
        idempotencyKey: `${fixturePrefix}fund`,
        ts: new Date(),
      },
    });
    await prisma.journalEntry.createMany({
      data: [
        { txId: funding.id, accountId: genesisAccount.id, amountBase: `-${userDepositBase}`, asset },
        { txId: funding.id, accountId: userAccountId, amountBase: userDepositBase, asset },
      ],
    });
    mocks.getSessionWallet.mockResolvedValue(wallet.walletId);
  }, 20_000);

  it("requires an authenticated wallet to read Earn state", async () => {
    mocks.getSessionWallet.mockResolvedValueOnce(null);
    const response = await GET();
    expect(response.status).toBe(401);
  });

  it("deposits, withdraws, accrues, claims from reserves, and safely replays signed actions", async () => {
    const depositRequest = await signedRequest({ action: "DEPOSIT", amountBase: "10000000", nonce: 1 });
    const depositBody = await depositRequest.clone().json();
    const depositResponse = await POST(depositRequest);
    const deposit = await depositResponse.json();
    expect(depositResponse.status).toBe(200);
    expect(deposit.replayed).toBe(false);
    positionId = deposit.positionId;
    expect(await readBalance(userAccountId)).toBe(0n);
    expect(await readBalance(poolAccountId)).toBe(10000000n);

    const replayResponse = await POST(new NextRequest("http://localhost/api/earn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(depositBody),
    }));
    expect(replayResponse.status).toBe(200);
    expect((await replayResponse.json()).replayed).toBe(true);
    expect(await readBalance(poolAccountId)).toBe(10000000n);

    const withdrawResponse = await POST(await signedRequest({
      action: "WITHDRAW",
      amountBase: "4000000",
      nonce: 2,
      positionId,
    }));
    expect(withdrawResponse.status).toBe(200);
    expect(await readBalance(userAccountId)).toBe(4000000n);
    expect(await readBalance(poolAccountId)).toBe(6000000n);

    await prisma.earnPosition.update({
      where: { id: positionId },
      data: { lastAccruedAt: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) },
    });
    const treasuryBalanceBeforeClaim = await readBalance(treasuryAccountId);
    const earnResponse = await GET();
    const earnState = await earnResponse.json();
    const earnPosition = earnState.positions.find((item: { id: string }) => item.id === positionId);
    expect(earnResponse.status).toBe(200);
    expect(earnPosition.accruedRewardsBase).toBe("300000");
    expect(earnPosition.claimableBase).toBe("300000");

    const claimResponse = await POST(await signedRequest({
      action: "CLAIM",
      amountBase: "300000",
      nonce: 3,
      positionId,
    }));
    expect(claimResponse.status).toBe(200);
    expect(await readBalance(userAccountId)).toBe(4300000n);
    expect(await readBalance(poolAccountId)).toBe(6000000n);

    const claimTransaction = await prisma.transaction.findUnique({
      where: { idempotencyKey: `earn:${wallet.walletId}:${asset}:3` },
      include: { entries: true },
    });
    expect(claimTransaction?.type).toBe("EARN_REWARD");
    expect(claimTransaction?.entries.reduce((sum, entry) => sum + BigInt(entry.amountBase), 0n)).toBe(0n);
    expect(await readBalance(treasuryAccountId)).toBe(treasuryBalanceBeforeClaim - 300000n);
  }, 20_000);

  it("rejects a signature that does not match the Earn action", async () => {
    const request = await signedRequest({ action: "DEPOSIT", amountBase: "1000000", nonce: 4 });
    const body = await request.json() as { payload: SignedPayload; signature: string };
    const invalidRequest = new NextRequest("http://localhost/api/earn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...body,
        payload: { ...body.payload, earn: { ...body.payload.earn, amountBase: "2000000" } },
      }),
    });
    const response = await POST(invalidRequest);
    expect(response.status).toBe(400);
    expect(await prisma.transaction.findUnique({
      where: { idempotencyKey: `earn:${wallet.walletId}:${asset}:4` },
    })).toBeNull();
  });

  afterAll(async () => {
    const transactions = await prisma.transaction.findMany({
      where: { idempotencyKey: { startsWith: fixturePrefix } },
      select: { id: true },
    });
    const earnTransactions = await prisma.transaction.findMany({
      where: { idempotencyKey: { startsWith: `earn:${wallet?.walletId}:${asset}:` } },
      select: { id: true },
    });
    const transactionIds = [...transactions, ...earnTransactions].map((transaction) => transaction.id);
    await prisma.$transaction(async (tx) => {
      if (transactionIds.length) {
        await tx.journalEntry.deleteMany({ where: { txId: { in: transactionIds } } });
        await tx.transaction.deleteMany({ where: { id: { in: transactionIds } } });
      }
      if (wallet?.walletId) {
        await tx.earnPosition.deleteMany({ where: { walletId: wallet.walletId } });
        await tx.account.deleteMany({ where: { walletId: wallet.walletId } });
        await tx.wallet.deleteMany({ where: { walletId: wallet.walletId } });
        await tx.user.deleteMany({ where: { walletId: wallet.walletId } });
      }
    });
    await prisma.$disconnect();
  });
});
