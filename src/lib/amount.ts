import { ASSET_DECIMALS, type Asset } from "@/lib/constants";

export function humanAmountToBase(value: string, asset: Asset): string {
  const normalized = value.trim().replace(",", ".");
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) {
    throw new Error("Enter a valid amount");
  }

  const [whole = "0", fraction = ""] = (normalized.startsWith(".") ? `0${normalized}` : normalized).split(".");
  const decimals = ASSET_DECIMALS[asset];
  if (fraction.length > decimals) {
    throw new Error(`Maximum ${decimals} decimal places`);
  }

  const base = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, "0") || "0");
  if (base <= 0n) throw new Error("Amount must be positive");
  return base.toString();
}
