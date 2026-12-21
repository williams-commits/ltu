import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import { Wallet } from "ethers";
import { createMnemonic, deriveWallet } from "@/lib/crypto/derivation";
import { getAdminMnemonic } from "@/lib/platform";
import { canonicalPayload, type SignedPayload } from "@/lib/ledger";
import { treasuryAddress } from "@/lib/treasury";
import type { Asset } from "@/lib/constants";

const mocks = vi.hoisted(() => ({ getSessionWallet: vi.fn() }));
vi.mock("@/lib/session", () => ({ getSessionWallet: mocks.getSessionWallet }));

import { POST } from "./submit/route";

const prisma = new PrismaClient();
const runId = randomUUID();
const testTransactionPrefix = `swap-integration:${runId}:`;
const amountInBase = "1000000";
const feeBase = "3000";
const amountOutBase = "500000000000000";
let wallet: Awaited<ReturnType<typeof deriveWallet>>;
let quoteId: string;
let userUsdcAccountId: string;
let adminUsdcAccountId: string;
let usdcFeeCollectorAccountId: string;
let originalTransferLock: string | null = null;
let originalTransferLockExists = false;
let transferLockTouched = false;

async function ensureAccount(
  kind: "USER" | "GENESIS_SUPPLY" | "ADMIN_TREASURY" | "FEE_COLLECTOR",
  asset: Asset,
  walletId?: string,
) {
  const account = await prisma.account.findFirst({
    where: { kind, asset, walletId: walletId ?? null },
  });
  return account ?? prisma.account.create({
    data: { kind, asset, ...(walletId ? { walletId } : {}) },
  });
}

async function createFixtureFunding(input: {
  asset: Asset;
  amountBase: string;
  from: string;
  to: string;
  debitAccountId: string;
  creditAccountId: string;
  key: string;
}) {
  const transaction = await prisma.transaction.create({
    data: {
      simHash: `swap-fixture-${randomUUID()}`,
      type: "FAUCET",
      from: input.from,
      to: input.to,
      asset: input.asset,
      amountBase: input.amountBase,
      feeBase: "0",
      nonce: 0,
      status: "CONFIRMED",
      signedPayload: "{}",
      signature: "test-fixture",
      idempotencyKey: input.key,
      ts: new Date(),
    },
  });
  await prisma.journalEntry.createMany({
    data: [
      { txId: transaction.id, accountId: input.debitAccountId, amountBase: `-${input.amountBase}`, asset: input.asset },
      { txId: transaction.id, accountId: input.creditAccountId, amountBase: input.amountBase, asset: input.asset },
    ],
  });
  return transaction.id;
}

function request(body: unknown) {
  return new NextRequest("http://localhost/api/swaps/submit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("internal swap settlement integration", () => {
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

    const userUsdc = await ensureAccount("USER", "USDC", wallet.walletId);
    const genesisUsdc = await ensureAccount("GENESIS_SUPPLY", "USDC");
    const genesisEth = await ensureAccount("GENESIS_SUPPLY", "ETH");
    const adminUsdc = await ensureAccount("ADMIN_TREASURY", "USDC");
    const adminEth = await ensureAccount("ADMIN_TREASURY", "ETH");
    const usdcFeeCollector = await ensureAccount("FEE_COLLECTOR", "USDC");
    userUsdcAccountId = userUsdc.id;
    adminUsdcAccountId = adminUsdc.id;
    usdcFeeCollectorAccountId = usdcFeeCollector.id;
    const adminWallet = await deriveWallet(getAdminMnemonic());
    await createFixtureFunding({
      asset: "USDC",
      amountBase: (BigInt(amountInBase) + BigInt(feeBase)).toString(),
      from: `swap-fixture-genesis:${runId}`,
      to: wallet.eth.address,
      debitAccountId: genesisUsdc.id,
      creditAccountId: userUsdc.id,
      key: `${testTransactionPrefix}fund-user`,
    });
    await createFixtureFunding({
      asset: "ETH",
      amountBase: "1000000000000000000",
      from: `swap-fixture-genesis:${runId}`,
      to: treasuryAddress(adminWallet, "ETH"),
      debitAccountId: genesisEth.id,
      creditAccountId: adminEth.id,
      key: `${testTransactionPrefix}fund-treasury`,
    });
    const quote = await prisma.swapQuote.create({
      data: {
        walletId: wallet.walletId,
        fromAsset: "USDC",
        toAsset: "ETH",
        amountInBase,
        feeBase,
        amountOutBase,
        fromPriceUsd: "1",
        toPriceUsd: "2000",
        fromAddress: wallet.eth.address,
        toAddress: wallet.eth.address,
        expiresAt: new Date(Date.now() + 30_000),
      },
    });
    quoteId = quote.id;
    const previousTransferLock = await prisma.platformSetting.findUnique({
      where: { key: "transfer_locked" },
    });
    originalTransferLockExists = previousTransferLock !== null;
    originalTransferLock = previousTransferLock?.value ?? null;
    transferLockTouched = true;
    await prisma.platformSetting.upsert({
      where: { key: "transfer_locked" },
      update: { value: "false" },
      create: { key: "transfer_locked", value: "false" },
    });
    mocks.getSessionWallet.mockResolvedValue(wallet.walletId);
  }, 20_000);

  it("settles both signed legs atomically and returns the same result on retry", async () => {
    const adminWallet = await deriveWallet(getAdminMnemonic());
    const payload: SignedPayload = {
      network: "ult-demo-1",
      chain: "ETH",
      from: wallet.eth.address,
      to: treasuryAddress(adminWallet, "ETH"),
      asset: "USDC",
      amountBase: amountInBase,
      feeBase,
      nonce: 1,
      ts: new Date().toISOString(),
      swap: {
        quoteId,
        fromAsset: "USDC",
        toAsset: "ETH",
        amountInBase,
        amountOutBase,
      },
    };
    const signature = await new Wallet(wallet.eth.privateKey).signMessage(canonicalPayload(payload));
    const body = { quoteId, payload, signature };

    const response = await POST(request(body));
    const result = await response.json();
    expect(response.status).toBe(200);
    expect(result).toMatchObject({
      inputSimHash: expect.stringMatching(/^0x[0-9a-f]{64}$/),
      outputSimHash: expect.stringMatching(/^0x[0-9a-f]{64}$/),
      replayed: false,
    });

    const execution = await prisma.swapExecution.findUnique({
      where: { quoteId },
      include: {
        inputTransaction: { include: { entries: true } },
        outputTransaction: { include: { entries: true } },
      },
    });
    expect(execution).not.toBeNull();
    expect(execution?.inputTransaction.type).toBe("SWAP");
    expect(execution?.outputTransaction.type).toBe("SWAP");
    expect(execution?.inputTransaction.feeBase).toBe(feeBase);
    expect(execution?.inputTransaction.entries.reduce((sum, entry) => sum + BigInt(entry.amountBase), 0n)).toBe(0n);
    expect(execution?.inputTransaction.entries).toHaveLength(3);
    const inputEntries = execution?.inputTransaction.entries ?? [];
    expect(inputEntries.find((entry) => entry.accountId === userUsdcAccountId)?.amountBase)
      .toBe(`-${BigInt(amountInBase) + BigInt(feeBase)}`);
    expect(inputEntries.find((entry) => entry.accountId === adminUsdcAccountId)?.amountBase).toBe(amountInBase);
    expect(inputEntries.find((entry) => entry.accountId === usdcFeeCollectorAccountId)?.amountBase).toBe(feeBase);
    expect(execution?.outputTransaction.entries.reduce((sum, entry) => sum + BigInt(entry.amountBase), 0n)).toBe(0n);
    const walletAccounts = await prisma.account.findMany({
      where: { walletId: wallet.walletId, kind: "USER" },
      include: { entries: true },
    });
    expect(walletAccounts.find((account) => account.asset === "USDC")?.entries
      .reduce((sum, entry) => sum + BigInt(entry.amountBase), 0n)).toBe(0n);
    expect(walletAccounts.find((account) => account.asset === "ETH")?.entries
      .reduce((sum, entry) => sum + BigInt(entry.amountBase), 0n)).toBe(BigInt(amountOutBase));

    const replay = await POST(request(body));
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual({ ...result, replayed: true });
    expect(await prisma.swapExecution.count({ where: { quoteId } })).toBe(1);
  }, 20_000);

  afterAll(async () => {
    const executions = await prisma.swapExecution.findMany({
      where: { walletId: wallet?.walletId },
      select: { inputTransactionId: true, outputTransactionId: true },
    });
    const seededTransactions = await prisma.transaction.findMany({
      where: { idempotencyKey: { startsWith: testTransactionPrefix } },
      select: { id: true },
    });
    const transactionIds = [
      ...executions.flatMap((execution) => [execution.inputTransactionId, execution.outputTransactionId]),
      ...seededTransactions.map((transaction) => transaction.id),
    ];
    if (wallet?.walletId) {
      await prisma.$transaction(async (tx) => {
        await tx.swapExecution.deleteMany({ where: { walletId: wallet.walletId } });
        await tx.swapQuote.deleteMany({ where: { walletId: wallet.walletId } });
        await tx.auditLog.deleteMany({ where: { actorWalletId: wallet.walletId, action: "SWAP_SUBMIT" } });
        if (transactionIds.length) {
          await tx.journalEntry.deleteMany({ where: { txId: { in: transactionIds } } });
          await tx.transaction.deleteMany({ where: { id: { in: transactionIds } } });
        }
        await tx.account.deleteMany({ where: { walletId: wallet.walletId } });
        await tx.wallet.deleteMany({ where: { walletId: wallet.walletId } });
        await tx.user.deleteMany({ where: { walletId: wallet.walletId } });
        if (transferLockTouched) {
          if (!originalTransferLockExists || originalTransferLock === null) {
            await tx.platformSetting.deleteMany({ where: { key: "transfer_locked" } });
          } else {
            await tx.platformSetting.upsert({
              where: { key: "transfer_locked" },
              update: { value: originalTransferLock },
              create: { key: "transfer_locked", value: originalTransferLock },
            });
          }
        }
      });
    }
    await prisma.$disconnect();
  });
});
