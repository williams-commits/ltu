import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { getNextNonce } from "@/lib/ledger-engine";
import { deriveWallet } from "@/lib/crypto/derivation";
import { getAdminMnemonic } from "@/lib/platform";
import { treasuryAddress } from "@/lib/treasury";
import { ASSET_METADATA, SUPPORTED_ASSETS } from "@/lib/asset-metadata";
import { compatibleWalletChains } from "@/lib/address";
import { humanAmountToBase } from "@/lib/amount";
import {
  balanceFromEntries,
  calculateSwapFeeBase,
  calculateSwapOutputBase,
  readFreshSwapPrices,
  SWAP_QUOTE_TTL_MS,
} from "@/lib/swap-engine";

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  if (!walletId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = z.object({
    fromAsset: z.enum(SUPPORTED_ASSETS),
    toAsset: z.enum(SUPPORTED_ASSETS),
    amount: z.string().min(1).max(100),
  }).safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid swap quote" }, { status: 400 });
  const { fromAsset, toAsset } = parsed.data;
  if (fromAsset === toAsset) return NextResponse.json({ error: "Choose two different assets" }, { status: 400 });

  let amountInBase: string;
  try {
    amountInBase = humanAmountToBase(parsed.data.amount, fromAsset);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid amount" }, { status: 400 });
  }
  let feeBase: string;
  try {
    feeBase = calculateSwapFeeBase(amountInBase);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Swap amount cannot cover the fee" }, { status: 422 });
  }

  const [user, transferLock, sourceWallet, destinationWallet, priceCache] = await Promise.all([
    prisma.user.findUnique({ where: { walletId }, select: { walletId: true } }),
    prisma.platformSetting.findUnique({ where: { key: "transfer_locked" } }),
    prisma.wallet.findFirst({
      where: { walletId, chain: { in: compatibleWalletChains(ASSET_METADATA[fromAsset].chain) } },
    }),
    prisma.wallet.findFirst({
      where: { walletId, chain: { in: compatibleWalletChains(ASSET_METADATA[toAsset].chain) } },
    }),
    prisma.priceCache.findUnique({ where: { id: "coingecko-60s" } }),
  ]);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (transferLock?.value === "true") return NextResponse.json({ error: "Transfers and swaps are temporarily locked" }, { status: 423 });
  if (!sourceWallet || !destinationWallet) {
    return NextResponse.json({ error: "Wallet address is unavailable for one of these networks" }, { status: 409 });
  }
  if (sourceWallet.frozen || destinationWallet.frozen) {
    return NextResponse.json({ error: "Wallet is frozen" }, { status: 403 });
  }
  if (!priceCache) return NextResponse.json({ error: "Fresh market prices are unavailable; refresh markets and try again" }, { status: 503 });
  const prices = readFreshSwapPrices(priceCache.prices, fromAsset, toAsset, priceCache.updatedAt);
  if (!prices) return NextResponse.json({ error: "Fresh market prices are unavailable; refresh markets and try again" }, { status: 503 });

  const [inputAccount, outputAccount] = await Promise.all([
    prisma.account.findFirst({
      where: { walletId, kind: "USER", asset: fromAsset },
      include: { entries: { select: { amountBase: true } } },
    }),
    prisma.account.findFirst({
      where: { walletId: null, kind: "ADMIN_TREASURY", asset: toAsset },
      include: { entries: { select: { amountBase: true } } },
    }),
  ]);
  if (balanceFromEntries(inputAccount?.entries ?? []) < BigInt(amountInBase) + BigInt(feeBase)) {
    return NextResponse.json({ error: "Insufficient balance for this swap and fee" }, { status: 409 });
  }
  const reserveBase = balanceFromEntries(outputAccount?.entries ?? []);
  let amountOutBase: string;
  try {
    amountOutBase = calculateSwapOutputBase({
      amountInBase,
      fromAsset,
      toAsset,
      fromPriceUsd: prices.fromPriceUsd,
      toPriceUsd: prices.toPriceUsd,
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not calculate swap quote" }, { status: 422 });
  }
  if (reserveBase < BigInt(amountOutBase)) {
    return NextResponse.json({
      error: `Treasury inventory is too low for this amount of ${ASSET_METADATA[toAsset].symbol}. Try a smaller amount or another receive asset.`,
    }, { status: 409 });
  }

  const adminWallet = await deriveWallet(getAdminMnemonic());
  const nonce = await getNextNonce(prisma, sourceWallet.address, fromAsset);
  const quote = await prisma.swapQuote.create({
    data: {
      walletId,
      fromAsset,
      toAsset,
      amountInBase,
      feeBase,
      amountOutBase,
      fromPriceUsd: prices.fromPriceUsd,
      toPriceUsd: prices.toPriceUsd,
      fromAddress: sourceWallet.address,
      toAddress: destinationWallet.address,
      expiresAt: new Date(Date.now() + SWAP_QUOTE_TTL_MS),
    },
  });
  return NextResponse.json({
    quoteId: quote.id,
    fromAsset,
    toAsset,
    amountInBase,
    feeBase,
    amountOutBase,
    fromPriceUsd: prices.fromPriceUsd,
    toPriceUsd: prices.toPriceUsd,
    fromAddress: sourceWallet.address,
    toAddress: destinationWallet.address,
    inputTreasuryAddress: treasuryAddress(adminWallet, ASSET_METADATA[fromAsset].chain),
    nonce,
    expiresAt: quote.expiresAt.toISOString(),
    network: "ult-demo-1",
  });
}
