import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { ASSET_METADATA, SUPPORTED_ASSETS } from "@/lib/asset-metadata";
import { deriveWallet } from "@/lib/crypto/derivation";
import { getAdminMnemonic } from "@/lib/platform";
import { canonicalPayload, NETWORK, simHash, verifySenderSignature, type SignedPayload } from "@/lib/ledger";
import { signTreasuryPayload, treasuryAddress } from "@/lib/treasury";
import { compatibleWalletChains } from "@/lib/address";
import { balanceFromEntries, calculateSwapFeeBase } from "@/lib/swap-engine";
import type { Asset } from "@/lib/constants";

const requestSchema = z.object({
  quoteId: z.string().min(1).max(128),
  payload: z.object({
    network: z.literal(NETWORK),
    chain: z.enum(["ETH", "CRO", "BNB", "BTC", "SOL", "TRON", "DOGE", "LTC", "XRP"]),
    from: z.string(),
    to: z.string(),
    asset: z.enum(SUPPORTED_ASSETS),
    amountBase: z.string().regex(/^[1-9]\d{0,77}$/),
    feeBase: z.string().regex(/^(0|[1-9]\d{0,77})$/),
    nonce: z.number().int().positive(),
    ts: z.string().datetime(),
    swap: z.object({
      quoteId: z.string().min(1).max(128),
      fromAsset: z.enum(SUPPORTED_ASSETS),
      toAsset: z.enum(SUPPORTED_ASSETS),
      amountInBase: z.string().regex(/^[1-9]\d{0,77}$/),
      amountOutBase: z.string().regex(/^[1-9]\d{0,77}$/),
    }),
  }),
  signature: z.string().min(1).max(1024),
});

class SwapExecutionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  if (!walletId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = requestSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid swap submission" }, { status: 400 });

  const quote = await prisma.swapQuote.findUnique({
    where: { id: parsed.data.quoteId },
    include: { execution: { include: { inputTransaction: true, outputTransaction: true } } },
  });
  if (!quote || quote.walletId !== walletId) return NextResponse.json({ error: "Swap quote not found" }, { status: 404 });
  if (quote.execution) {
    return NextResponse.json({
      inputSimHash: quote.execution.inputTransaction.simHash,
      outputSimHash: quote.execution.outputTransaction.simHash,
      replayed: true,
    });
  }
  if (quote.expiresAt.getTime() <= Date.now()) {
    return NextResponse.json({ error: "Swap quote expired; request a new quote" }, { status: 410 });
  }
  const activeQuote = quote;
  let expectedFeeBase: string;
  try {
    expectedFeeBase = calculateSwapFeeBase(activeQuote.amountInBase);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Swap quote fee is invalid" }, { status: 400 });
  }
  if (activeQuote.feeBase !== expectedFeeBase) {
    return NextResponse.json({ error: "Swap quote fee is invalid" }, { status: 409 });
  }
  const payload = parsed.data.payload as SignedPayload;
  const payloadSwap = payload.swap;
  if (!payloadSwap) return NextResponse.json({ error: "Signed swap details are missing" }, { status: 400 });
  const intent = {
    quoteId: activeQuote.id,
    fromAsset: activeQuote.fromAsset,
    toAsset: activeQuote.toAsset,
    amountInBase: activeQuote.amountInBase,
    amountOutBase: activeQuote.amountOutBase,
  };
  const sourceChain = ASSET_METADATA[activeQuote.fromAsset].chain;
  const outputChain = ASSET_METADATA[activeQuote.toAsset].chain;
  const adminWallet = await deriveWallet(getAdminMnemonic());
  const sourceTreasuryAddress = treasuryAddress(adminWallet, sourceChain);

  if (
    payload.chain !== sourceChain ||
    payload.from !== activeQuote.fromAddress ||
    payload.to !== sourceTreasuryAddress ||
    payload.asset !== activeQuote.fromAsset ||
    payload.amountBase !== activeQuote.amountInBase ||
    payload.feeBase !== activeQuote.feeBase ||
    payloadSwap.quoteId !== intent.quoteId ||
    payloadSwap.fromAsset !== intent.fromAsset ||
    payloadSwap.toAsset !== intent.toAsset ||
    payloadSwap.amountInBase !== intent.amountInBase ||
    payloadSwap.amountOutBase !== intent.amountOutBase ||
    Math.abs(Date.now() - Date.parse(payload.ts)) > 5 * 60_000
  ) {
    return NextResponse.json({ error: "Signed swap details do not match the quote" }, { status: 400 });
  }

  const [senderWallet, receiverWallet, transferLock] = await Promise.all([
    prisma.wallet.findUnique({ where: { address: activeQuote.fromAddress } }),
    prisma.wallet.findUnique({ where: { address: activeQuote.toAddress } }),
    prisma.platformSetting.findUnique({ where: { key: "transfer_locked" } }),
  ]);
  if (!senderWallet || senderWallet.walletId !== walletId ||
    !compatibleWalletChains(sourceChain).includes(senderWallet.chain)) {
    return NextResponse.json({ error: "Swap source wallet does not match the session" }, { status: 403 });
  }
  if (!receiverWallet || receiverWallet.walletId !== walletId ||
    !compatibleWalletChains(outputChain).includes(receiverWallet.chain)) {
    return NextResponse.json({ error: "Swap destination wallet does not match the session" }, { status: 403 });
  }
  if (senderWallet.frozen || receiverWallet.frozen) return NextResponse.json({ error: "Wallet is frozen" }, { status: 403 });
  if (transferLock?.value === "true") return NextResponse.json({ error: "Transfers and swaps are temporarily locked" }, { status: 423 });
  if (!verifySenderSignature(payload, parsed.data.signature, senderWallet.address, senderWallet.publicKey)) {
    return NextResponse.json({ error: "Invalid swap signature" }, { status: 401 });
  }

  const outputTreasuryAddress = treasuryAddress(adminWallet, outputChain);
  const outputPayload: SignedPayload = {
    network: NETWORK,
    chain: outputChain,
    from: outputTreasuryAddress,
    to: activeQuote.toAddress,
    asset: activeQuote.toAsset,
    amountBase: activeQuote.amountOutBase,
    feeBase: "0",
    nonce: 1,
    ts: payload.ts,
    swap: intent,
  };
  const inputHash = simHash(payload, parsed.data.signature);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const currentQuote = await tx.swapQuote.findUnique({
        where: { id: activeQuote.id },
        include: { execution: { include: { inputTransaction: true, outputTransaction: true } } },
      });
      if (currentQuote?.execution) {
        return {
          inputSimHash: currentQuote.execution.inputTransaction.simHash,
          outputSimHash: currentQuote.execution.outputTransaction.simHash,
          replayed: true,
        };
      }
      const claimedQuote = await tx.swapQuote.updateMany({
        where: { id: activeQuote.id, walletId, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() },
      });
      if (claimedQuote.count !== 1) throw new SwapExecutionError("Swap quote expired or was already used", 409);

      const [currentSender, currentReceiver, currentLock] = await Promise.all([
        tx.wallet.findUnique({ where: { address: activeQuote.fromAddress } }),
        tx.wallet.findUnique({ where: { address: activeQuote.toAddress } }),
        tx.platformSetting.findUnique({ where: { key: "transfer_locked" } }),
      ]);
      if (!currentSender || !currentReceiver ||
        currentSender.walletId !== walletId || currentReceiver.walletId !== walletId) {
        throw new SwapExecutionError("Swap wallets are no longer available", 403);
      }
      if (currentSender.frozen || currentReceiver.frozen) throw new SwapExecutionError("Wallet is frozen", 403);
      if (currentLock?.value === "true") throw new SwapExecutionError("Transfers and swaps are temporarily locked", 423);

      async function getOrCreateAccount(
        kind: "USER" | "ADMIN_TREASURY" | "FEE_COLLECTOR",
        asset: Asset,
        accountWalletId: string | null,
      ) {
        const account = await tx.account.findFirst({
          where: { kind, asset, walletId: accountWalletId },
          include: { entries: { select: { amountBase: true } } },
        });
        if (account) return account;
        return tx.account.create({
          data: { kind, asset, ...(accountWalletId ? { walletId: accountWalletId } : {}) },
          include: { entries: { select: { amountBase: true } } },
        });
      }

      const inputUser = await getOrCreateAccount("USER", activeQuote.fromAsset, walletId);
      const inputTreasury = await getOrCreateAccount("ADMIN_TREASURY", activeQuote.fromAsset, null);
      const inputFeeCollector = await getOrCreateAccount("FEE_COLLECTOR", activeQuote.fromAsset, null);
      const outputTreasury = await getOrCreateAccount("ADMIN_TREASURY", activeQuote.toAsset, null);
      const outputUser = await getOrCreateAccount("USER", activeQuote.toAsset, walletId);
      const accountIds = [inputUser.id, inputTreasury.id, inputFeeCollector.id, outputTreasury.id, outputUser.id].sort();
      await tx.$queryRaw`SELECT "id" FROM "Account" WHERE "id" IN (${Prisma.join(accountIds)}) ORDER BY "id" FOR UPDATE`;

      const [inputEntries, outputEntries] = await Promise.all([
        tx.journalEntry.findMany({
          where: { accountId: inputUser.id, asset: activeQuote.fromAsset },
          select: { amountBase: true },
        }),
        tx.journalEntry.findMany({
          where: { accountId: outputTreasury.id, asset: activeQuote.toAsset },
          select: { amountBase: true },
        }),
      ]);
      if (balanceFromEntries(inputEntries) < BigInt(activeQuote.amountInBase) + BigInt(activeQuote.feeBase)) {
        throw new SwapExecutionError("Insufficient balance for this swap and fee", 409);
      }
      if (balanceFromEntries(outputEntries) < BigInt(activeQuote.amountOutBase)) {
        throw new SwapExecutionError("Treasury output inventory changed; request a new quote", 409);
      }

      const [previousInput, previousOutput] = await Promise.all([
        tx.transaction.findFirst({
          where: { from: activeQuote.fromAddress, asset: activeQuote.fromAsset },
          orderBy: { nonce: "desc" },
          select: { nonce: true },
        }),
        tx.transaction.findFirst({
          where: { from: outputTreasuryAddress, asset: activeQuote.toAsset },
          orderBy: { nonce: "desc" },
          select: { nonce: true },
        }),
      ]);
      const expectedInputNonce = (previousInput?.nonce ?? 0) + 1;
      if (payload.nonce !== expectedInputNonce) {
        throw new SwapExecutionError("Wallet transaction sequence changed; request a new quote", 409);
      }
      const outputNonce = (previousOutput?.nonce ?? 0) + 1;
      outputPayload.nonce = outputNonce;
      const finalOutputSignature = await signTreasuryPayload(adminWallet, outputPayload);
      const finalOutputHash = simHash(outputPayload, finalOutputSignature);

      const inputTransaction = await tx.transaction.create({
        data: {
          simHash: inputHash,
          type: "SWAP",
          from: payload.from,
          to: payload.to,
          asset: payload.asset,
          amountBase: payload.amountBase,
          feeBase: activeQuote.feeBase,
          nonce: payload.nonce,
          signedPayload: canonicalPayload(payload),
          signature: parsed.data.signature,
          idempotencyKey: `swap-in:${activeQuote.id}`,
          ts: new Date(payload.ts),
        },
      });
      const inputTotalDebitBase = (BigInt(activeQuote.amountInBase) + BigInt(activeQuote.feeBase)).toString();
      const outputTransaction = await tx.transaction.create({
        data: {
          simHash: finalOutputHash,
          type: "SWAP",
          from: outputPayload.from,
          to: outputPayload.to,
          asset: outputPayload.asset,
          amountBase: outputPayload.amountBase,
          feeBase: "0",
          nonce: outputPayload.nonce,
          signedPayload: canonicalPayload(outputPayload),
          signature: finalOutputSignature,
          idempotencyKey: `swap-out:${activeQuote.id}`,
          ts: new Date(outputPayload.ts),
        },
      });
      await tx.journalEntry.createMany({
        data: [
          { txId: inputTransaction.id, accountId: inputUser.id, amountBase: `-${inputTotalDebitBase}`, asset: activeQuote.fromAsset },
          { txId: inputTransaction.id, accountId: inputTreasury.id, amountBase: activeQuote.amountInBase, asset: activeQuote.fromAsset },
          { txId: inputTransaction.id, accountId: inputFeeCollector.id, amountBase: activeQuote.feeBase, asset: activeQuote.fromAsset },
          { txId: outputTransaction.id, accountId: outputTreasury.id, amountBase: `-${activeQuote.amountOutBase}`, asset: activeQuote.toAsset },
          { txId: outputTransaction.id, accountId: outputUser.id, amountBase: activeQuote.amountOutBase, asset: activeQuote.toAsset },
        ],
      });
      await tx.swapExecution.create({
        data: {
          walletId,
          quoteId: activeQuote.id,
          inputTransactionId: inputTransaction.id,
          outputTransactionId: outputTransaction.id,
        },
      });
      return { inputSimHash: inputHash, outputSimHash: finalOutputHash, replayed: false };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (!result.replayed) {
      await prisma.auditLog.create({
        data: {
          actorWalletId: walletId,
          action: "SWAP_SUBMIT",
          meta: {
            quoteId: activeQuote.id,
            fromAsset: activeQuote.fromAsset,
            toAsset: activeQuote.toAsset,
            amountInBase: activeQuote.amountInBase,
            feeBase: activeQuote.feeBase,
            amountOutBase: activeQuote.amountOutBase,
            inputSimHash: result.inputSimHash,
            outputSimHash: result.outputSimHash,
          },
        },
      });
    }
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof SwapExecutionError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({ error: "Swap conflicted with another ledger update; request a new quote" }, { status: 409 });
    }
    throw error;
  }
}
