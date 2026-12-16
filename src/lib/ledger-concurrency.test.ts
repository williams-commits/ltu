import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { submitLedgerTransaction } from "./ledger-engine";
import { SignedPayload } from "./ledger";

const prisma = new PrismaClient();

describe("ledger concurrency", () => {
  it("allows 20 identical idempotent sends to spend exactly once", async () => {
    const walletId = "test-concurrency-wallet";
    await prisma.user.upsert({ where:{ walletId }, update:{}, create:{ walletId } });
    await prisma.wallet.upsert({
      where:{ address:"test-concurrency-address" },
      update:{ walletId },
      create:{ walletId, chain:"ETH", address:"test-concurrency-address", derivationPath:"m/44'/60'/0'/0/0" },
    });
    const previous = await prisma.transaction.findFirst({ where:{ from:"FAUCET_TREASURY", asset:"ETH" }, orderBy:{ nonce:"desc" } });
    const nonce = (previous?.nonce ?? 0) + 1;
    const payload: SignedPayload = {
      network:"ult-demo-1", chain:"ETH", from:"FAUCET_TREASURY", to:"test-concurrency-address",
      asset:"ETH", amountBase:"12345", feeBase:"0", nonce, ts:new Date().toISOString(),
    };
    const idempotencyKey = `concurrency:${payload.nonce}`;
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
    await expect(submitLedgerTransaction(prisma, {
      payload,
      signature:"sim_test_signature",
      idempotencyKey:`${idempotencyKey}:replay`,
      type:"FAUCET",
    })).rejects.toThrow("Nonce replay rejected");
  }, 15_000);

  afterAll(async () => prisma.$disconnect());
});
