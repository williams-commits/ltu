import { ASSET_DECIMALS, type Asset } from "@/lib/constants";
import { getAssetDisplaySymbol } from "@/lib/asset-metadata";

function isAsset(value: string): value is Asset {
  return Object.prototype.hasOwnProperty.call(ASSET_DECIMALS, value);
}

export function formatAssetAmount(value: string, asset: string) {
  if (!/^-?\d+$/.test(value) || !isAsset(asset)) return `${value} base units`;
  const decimals = ASSET_DECIMALS[asset];
  const amount = BigInt(value);
  const scale = 10n ** BigInt(decimals);
  const absolute = amount < 0n ? -amount : amount;
  const whole = (absolute / scale).toLocaleString("en-US");
  const fraction = (absolute % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${amount < 0n ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""} ${getAssetDisplaySymbol(asset)}`;
}
