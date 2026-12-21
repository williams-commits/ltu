import { afterAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { submitLedgerTransaction } from "./ledger-engine";
import { SignedPayload } from "./ledger";
import { parseProtocolTransactionData } from "./protocol-transactions";
import { FEES } from "./constants";

const prisma = new PrismaClient();
const runId = randomUUID();
const walletId = `test-concurrency-wallet-${runId}`;
const recipientAddress = `test-concurrency-address-${runId}`;
const idempotencyKeyPrefix = `concurrency:${runId}:`;

describe("ledger concurrency", () => {
  it("allows 20 identical idempotent sends to spend exactly once", async () => {
    await prisma.user.upsert({ where:{ walletId }, update:{}, create:{ walletId } });
    await prisma.wallet.upsert({
      where:{ address:recipientAddress },
      update:{ walletId },
      create:{ walletId, chain:"ETH", address:recipientAddress, derivationPath:"m/44'/60'/0'/0/0" },
    });
    const nonce = 1;
    const payload: SignedPayload = {
      network:"ult-demo-1", chain:"ETH", from:`test-faucet-${runId}`, to:recipientAddress,
      asset:"ETH", amountBase:"12345", feeBase:FEES.ETH, nonce, ts:new Date().toISOString(),
    };
    const idempotencyKey = `${idempotencyKeyPrefix}${payload.nonce}`;
    const sends = Array.from({ length:20 }, () => submitLedgerTransaction(prisma, {
      payload,
      signature:"sim_test_signature",
      idempotencyKey,
      type:"FAUCET",
    }));
    const results = await Promise.allSettled(sends);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    expect(fulfilled.length).toBeGreaterThan(0);
    const hashes = new Set(fulfilled.map((result) => (result as PromiseFulfilledResult<{simHash:string}>).value.simHash));
    expect(hashes.size).toBe(1);

    const transaction = await prisma.transaction.findUnique({
      where: { idempotencyKey },
      include: { entries: true },
    });
    expect(transaction).not.toBeNull();
    expect(transaction?.entries).toHaveLength(3);
    expect(transaction?.entries.reduce((sum, entry) => sum + BigInt(entry.amountBase), 0n)).toBe(0n);
    const protocolData = parseProtocolTransactionData(transaction?.protocolData);
    expect(protocolData?.format).toBe("evm-etherscan-v1");
    if (protocolData?.format === "evm-etherscan-v1") expect(protocolData.nonce).toBe(0);
    await expect(submitLedgerTransaction(prisma, {
      payload,
      signature:"sim_test_signature",
      idempotencyKey:`${idempotencyKey}:replay`,
      type:"FAUCET",
    })).rejects.toThrow("Nonce replay rejected");
  }, 15_000);

  afterAll(async () => {
    const transactions = await prisma.transaction.findMany({
      where: { idempotencyKey: { startsWith: idempotencyKeyPrefix } },
      select: { id: true },
    });
    const transactionIds = transactions.map((transaction) => transaction.id);
    await prisma.$transaction(async (tx) => {
      if (transactionIds.length) {
        await tx.journalEntry.deleteMany({ where: { txId: { in: transactionIds } } });
        await tx.transaction.deleteMany({ where: { id: { in: transactionIds } } });
      }
      await tx.account.deleteMany({ where: { walletId } });
      await tx.wallet.deleteMany({ where: { walletId } });
      await tx.user.deleteMany({ where: { walletId } });
    });
    await prisma.$disconnect();
  });
});
