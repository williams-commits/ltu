import { Prisma, PrismaClient } from "@prisma/client";
import { parseBigInt, SignedPayload, simHash } from "./ledger";
import { Asset, FEES } from "./constants";
import { getAssetsForChain } from "./asset-metadata";
import { createProtocolTransactionData } from "./protocol-transactions";

export type SubmitInput = {
  payload: SignedPayload;
  signature: string;
  idempotencyKey: string;
  type: "FAUCET" | "TRANSFER" | "ADMIN_SEND";
};

export async function getBalance(
  prisma: PrismaClient,
  walletId: string,
  asset: Asset,
): Promise<bigint> {
  const result = await prisma.account.findMany({
    where: { walletId, kind: "USER", asset },
    include: { entries: true },
  });
  return result.reduce((balance, account) =>
    balance + account.entries.reduce((sum, entry) => sum + BigInt(entry.amountBase), BigInt(0)),
  BigInt(0));
}

export async function getNextNonce(
  prisma: PrismaClient,
  from: string,
  asset: Asset,
): Promise<number> {
  const latest = await prisma.transaction.findFirst({
    where: { from, asset },
    orderBy: { nonce: "desc" },
  });
  return (latest?.nonce ?? 0) + 1;
}

export async function submitLedgerTransaction(
  prisma: PrismaClient,
  input: SubmitInput,
): Promise<{ simHash: string; nonce: number }> {
  const amount = parseBigInt(input.payload.amountBase);
  const fee = parseBigInt(input.payload.feeBase);
  if (amount <= BigInt(0)) throw new Error("Amount must be positive");
  if (input.payload.network !== "ult-demo-1") throw new Error("Invalid network");
  if (input.payload.asset === "USDC" && input.payload.chain !== "ETH") throw new Error("USDC must use ETH chain");
  if (input.payload.asset !== "USDC" && input.payload.asset !== input.payload.chain) throw new Error("Chain and asset mismatch");
  if (fee !== BigInt(0) && fee !== BigInt(FEES[input.payload.asset])) {
    throw new Error("Fee does not match the fixed in-asset fee");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.transaction.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) return { simHash: existing.simHash, nonce: existing.nonce };

    const nonce = input.payload.nonce;
    const nonceUsed = await tx.transaction.findUnique({
      where: { from_asset_nonce: { from: input.payload.from, asset: input.payload.asset, nonce } },
    });
    if (nonceUsed) throw new Error("Nonce replay rejected");
    const previous = await tx.transaction.findFirst({
      where: { from: input.payload.from, asset: input.payload.asset },
      orderBy: { nonce: "desc" },
      select: { nonce: true },
    });
    const expectedNonce = (previous?.nonce ?? 0) + 1;
    if (nonce !== expectedNonce) throw new Error(`Nonce mismatch: expected ${expectedNonce}`);

    let senderWalletId = input.payload.from;
    let recipientWalletId = input.payload.to;
    const fromWallet = await tx.wallet.findUnique({ where: { address: input.payload.from } });
    const toWallet = await tx.wallet.findUnique({ where: { address: input.payload.to } });

    if (input.type === "FAUCET") {
      senderWalletId = "FAUCET_TREASURY";
      recipientWalletId = toWallet?.walletId ?? input.payload.to;
    } else if (input.type === "ADMIN_SEND") {
      senderWalletId = "ADMIN_TREASURY";
      recipientWalletId = toWallet?.walletId ?? input.payload.to;
    } else {
      senderWalletId = fromWallet?.walletId ?? input.payload.from;
      recipientWalletId = toWallet?.walletId ?? input.payload.to;
    }

    if (fromWallet?.frozen || toWallet?.frozen) throw new Error("Wallet is frozen");
    if (senderWalletId === recipientWalletId) throw new Error("Self-send is disabled");

    const senderKind =
      senderWalletId === "FAUCET_TREASURY" ? "FAUCET_TREASURY" :
      senderWalletId === "ADMIN_TREASURY" ? "ADMIN_TREASURY" : "USER";
    let sender = await tx.account.findFirst({
      where: senderKind === "USER"
        ? { walletId: senderWalletId, kind: "USER", asset: input.payload.asset }
        : { walletId: null, kind: senderKind, asset: input.payload.asset },
    });
    if (!sender) {
      sender = await tx.account.create({
        data: senderKind === "USER"
          ? { walletId: senderWalletId, kind: "USER", asset: input.payload.asset }
          : { kind: senderKind, asset: input.payload.asset },
      });
    }

    let recipient = await tx.account.findFirst({
      where: { walletId: recipientWalletId, kind: "USER", asset: input.payload.asset },
    });
    if (!recipient) {
      recipient = await tx.account.create({
        data: { walletId: recipientWalletId, kind: "USER", asset: input.payload.asset },
      });
    }

    let feeCollector = await tx.account.findFirst({
      where: { walletId: null, kind: "FEE_COLLECTOR", asset: input.payload.asset },
    });
    if (!feeCollector) {
      feeCollector = await tx.account.create({
        data: { kind: "FEE_COLLECTOR", asset: input.payload.asset },
      });
    }

    await tx.$queryRaw`SELECT "id" FROM "Account" WHERE "id" IN (${sender.id}, ${recipient.id}, ${feeCollector.id}) FOR UPDATE`;

    const senderEntries = await tx.journalEntry.findMany({
      where: { accountId: sender.id, asset: input.payload.asset },
      select: { amountBase: true },
    });
    const balance = senderEntries.reduce((sum, entry) => sum + BigInt(entry.amountBase), BigInt(0));
    if (balance < amount + fee) throw new Error("Insufficient balance");

    const hash = simHash(input.payload, input.signature);
    const evmNonce = input.payload.chain === "ETH" || input.payload.chain === "CRO"
      ? await tx.transaction.count({
          where: {
            from: input.payload.from,
            asset: { in: getAssetsForChain(input.payload.chain) },
          },
        })
      : 0;
    const protocolData = createProtocolTransactionData(input.payload, hash, evmNonce);
    const transaction = await tx.transaction.create({
      data: {
        simHash: hash,
        type: input.type,
        from: input.payload.from,
        to: input.payload.to,
        asset: input.payload.asset,
        amountBase: input.payload.amountBase,
        feeBase: input.payload.feeBase,
        protocolData,
        nonce,
        signedPayload: JSON.stringify(input.payload),
        signature: input.signature,
        idempotencyKey: input.idempotencyKey,
        ts: new Date(input.payload.ts),
      },
    });

    await tx.journalEntry.createMany({
      data: [
        { txId: transaction.id, accountId: sender.id, amountBase: `-${amount + fee}`, asset: input.payload.asset },
        { txId: transaction.id, accountId: recipient.id, amountBase: amount.toString(), asset: input.payload.asset },
        { txId: transaction.id, accountId: feeCollector.id, amountBase: fee.toString(), asset: input.payload.asset },
      ],
    });

    const journalRows = await tx.journalEntry.findMany({
      where: { txId: transaction.id, asset: input.payload.asset },
      select: { amountBase: true },
    });
    const journalSum = journalRows.reduce((sum, entry) => sum + BigInt(entry.amountBase), BigInt(0));
    if (journalSum !== BigInt(0)) throw new Error("Journal is not balanced");

    return { simHash: hash, nonce };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
