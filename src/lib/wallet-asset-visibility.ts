import { ASSET_DECIMALS, type Asset } from "@/lib/constants";
import { SUPPORTED_ASSETS } from "@/lib/asset-metadata";

export const DEFAULT_VISIBLE_ASSETS: readonly Asset[] = SUPPORTED_ASSETS.slice(0, 10);

export function readVisibleAssets(value: unknown): Asset[] {
  if (!Array.isArray(value)) return [...DEFAULT_VISIBLE_ASSETS];
  return SUPPORTED_ASSETS.filter((asset) => value.includes(asset));
}

export function getOrderedVisibleAssets(
  visibleAssets: readonly Asset[],
  balances: Readonly<Record<Asset, string>>,
  prices: Readonly<Record<Asset, number | null>>,
): Asset[] {
  const visible = new Set(visibleAssets);
  for (const asset of SUPPORTED_ASSETS) {
    if (BigInt(balances[asset]) > 0n) visible.add(asset);
  }

  const usdValue = (asset: Asset) => {
    const balanceBase = BigInt(balances[asset]);
    const price = prices[asset];
    if (price === null || !Number.isFinite(price)) {
      return balanceBase > 0n ? Number.NEGATIVE_INFINITY : 0;
    }
    const value = Number(balanceBase) / 10 ** ASSET_DECIMALS[asset] * price;
    return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
  };

  return [...visible].sort((left, right) => {
    const leftValue = usdValue(left);
    const rightValue = usdValue(right);
    if (leftValue === rightValue) return 0;
    return leftValue > rightValue ? -1 : 1;
  });
}
