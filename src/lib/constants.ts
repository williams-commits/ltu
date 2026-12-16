export const NETWORK = "ult-demo-1";

export const ASSET_DECIMALS = {
  ETH: 18,
  BTC: 8,
  SOL: 9,
  CRO: 18,
  USDC: 6,
} as const;

export type Asset = keyof typeof ASSET_DECIMALS;

export const FEES: Record<Asset, string> = {
  ETH: "210000000000000",
  BTC: "2000",
  SOL: "5000000",
  CRO: "10000000000000000",
  USDC: "500000",
};

export const DRIPS: Record<Asset, string> = {
  ETH: "500000000000000000",
  BTC: "1000000",
  SOL: "5000000000",
  CRO: "100000000000000000000",
  USDC: "500000000",
};

export const CONFIRMATIONS: Record<"ETH" | "CRO" | "BTC" | "SOL", number> = {
  ETH: 12,
  BTC: 2,
  SOL: 1,
  CRO: 5,
};

export const BLOCK_SECONDS: Record<"ETH" | "CRO" | "BTC" | "SOL", number> = {
  ETH: 12,
  BTC: 30,
  SOL: 2,
  CRO: 6,
};
