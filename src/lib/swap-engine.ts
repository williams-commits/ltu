import { ASSET_DECIMALS, type Asset } from "@/lib/constants";
import { ASSET_METADATA } from "@/lib/asset-metadata";

export const SWAP_QUOTE_TTL_MS = 30_000;
export const SWAP_MARKET_MAX_AGE_MS = 90_000;
export const SWAP_FEE_BPS = 30;
const SWAP_FEE_DENOMINATOR = 10_000n;

type MarketAssetPrice = {
  symbol?: unknown;
  walletAssets?: unknown;
  priceUsd?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decimalFraction(value: string): { numerator: bigint; denominator: bigint } {
  const match = /^(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(value);
  if (!match) throw new Error("Market price is invalid");

  const fraction = match[2] ?? "";
  const exponent = Number(match[3] ?? 0);
  const digits = BigInt(`${match[1]}${fraction}`);
  const scale = fraction.length - exponent;
  return scale < 0
    ? { numerator: digits * 10n ** BigInt(-scale), denominator: 1n }
    : { numerator: digits, denominator: 10n ** BigInt(scale) };
}

export function calculateSwapFeeBase(amountInBase: string): string {
  if (!/^[1-9]\d*$/.test(amountInBase)) throw new Error("Swap amount must be positive");
  const amount = BigInt(amountInBase);
  const fee = (amount * BigInt(SWAP_FEE_BPS) + SWAP_FEE_DENOMINATOR - 1n) / SWAP_FEE_DENOMINATOR;
  if (fee >= amount) throw new Error("Swap amount is too small to cover the fee");
  return fee.toString();
}

export function maximumSwapInputBase(balanceBase: string): string {
  if (!/^\d+$/.test(balanceBase)) throw new Error("Balance must be an unsigned base-unit integer");
  const balance = BigInt(balanceBase);
  let amount = balance * SWAP_FEE_DENOMINATOR / (SWAP_FEE_DENOMINATOR + BigInt(SWAP_FEE_BPS));
  while (amount > 0n) {
    const fee = (amount * BigInt(SWAP_FEE_BPS) + SWAP_FEE_DENOMINATOR - 1n) / SWAP_FEE_DENOMINATOR;
    if (fee < amount && amount + fee <= balance) break;
    amount -= 1n;
  }
  return amount.toString();
}

export function calculateSwapOutputBase(input: {
  amountInBase: string;
  fromAsset: Asset;
  toAsset: Asset;
  fromPriceUsd: string;
  toPriceUsd: string;
}): string {
  if (!/^[1-9]\d*$/.test(input.amountInBase)) throw new Error("Swap amount must be positive");
  if (input.fromAsset === input.toAsset) throw new Error("Choose two different assets");
  const fromPrice = decimalFraction(input.fromPriceUsd);
  const toPrice = decimalFraction(input.toPriceUsd);
  if (fromPrice.numerator <= 0n || toPrice.numerator <= 0n) {
    throw new Error("Market price is unavailable");
  }

  const amountOut =
    BigInt(input.amountInBase) *
    fromPrice.numerator *
    toPrice.denominator *
    10n ** BigInt(ASSET_DECIMALS[input.toAsset]) /
    (fromPrice.denominator *
      toPrice.numerator *
      10n ** BigInt(ASSET_DECIMALS[input.fromAsset]));
  if (amountOut <= 0n) throw new Error("Swap amount is below the minimum precision");
  return amountOut.toString();
}

export function readFreshSwapPrices(
  snapshot: unknown,
  fromAsset: Asset,
  toAsset: Asset,
  updatedAt: Date,
  now = Date.now(),
): { fromPriceUsd: string; toPriceUsd: string } | null {
  if (now - updatedAt.getTime() > SWAP_MARKET_MAX_AGE_MS || updatedAt.getTime() > now + 5_000) {
    return null;
  }
  if (!isRecord(snapshot) || !Array.isArray(snapshot.marketAssets)) return null;

  const prices = snapshot.marketAssets.filter(isRecord) as MarketAssetPrice[];
  function getPrice(asset: Asset): string | null {
    const metadata = ASSET_METADATA[asset];
    const exact = prices.find((item) =>
      Array.isArray(item.walletAssets) && item.walletAssets.includes(asset),
    );
    const match = exact ?? (metadata.symbol === "USDT"
      ? undefined
      : prices.find((item) => item.symbol === metadata.symbol));
    const price = match?.priceUsd;
    return typeof price === "number" && Number.isFinite(price) && price > 0
      ? price.toString()
      : null;
  }

  const fromPriceUsd = getPrice(fromAsset);
  const toPriceUsd = getPrice(toAsset);
  return fromPriceUsd && toPriceUsd ? { fromPriceUsd, toPriceUsd } : null;
}

export function balanceFromEntries(entries: readonly { amountBase: string }[]): bigint {
  return entries.reduce((balance, entry) => balance + BigInt(entry.amountBase), 0n);
}
