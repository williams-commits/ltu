export const NETWORK = "ult-demo-1";

export const ASSET_DECIMALS = {
  ETH: 18,
  BTC: 8,
  SOL: 9,
  CRO: 18,
  USDC: 6,
  BNB: 18,
  USDT_ETH: 6,
  USDT_SOL: 6,
  USDT_BNB: 18,
  TRX: 6,
  USDT_TRON: 6,
  DOGE: 8,
  LTC: 8,
  XRP: 6,
} as const;

export type Asset = keyof typeof ASSET_DECIMALS;
export const SUPPORTED_CHAINS = ["ETH", "CRO", "BNB", "BTC", "SOL", "TRON", "DOGE", "LTC", "XRP"] as const;
export type Chain = (typeof SUPPORTED_CHAINS)[number];

export const FEES: Record<Asset, string> = {
  ETH: "210000000000000",
  BTC: "2000",
  SOL: "5000000",
  CRO: "10000000000000000",
  USDC: "500000",
  BNB: "0",
  USDT_ETH: "0",
  USDT_SOL: "0",
  USDT_BNB: "0",
  TRX: "0",
  USDT_TRON: "0",
  DOGE: "0",
  LTC: "0",
  XRP: "0",
};

export const DRIPS: Record<Asset, string> = {
  ETH: "500000000000000000",
  BTC: "1000000",
  SOL: "5000000000",
  CRO: "100000000000000000000",
  USDC: "500000000",
  BNB: "0",
  USDT_ETH: "0",
  USDT_SOL: "0",
  USDT_BNB: "0",
  TRX: "0",
  USDT_TRON: "0",
  DOGE: "0",
  LTC: "0",
  XRP: "0",
};

export const CONFIRMATIONS: Record<Chain, number> = {
  ETH: 12,
  BTC: 4,
  SOL: 2,
  CRO: 5,
  BNB: 15,
  TRON: 19,
  DOGE: 6,
  LTC: 6,
  XRP: 1,
};

export const BLOCK_SECONDS: Record<Chain, number> = {
  ETH: 12,
  BTC: 30,
  SOL: 2,
  CRO: 6,
  BNB: 3,
  TRON: 3,
  DOGE: 60,
  LTC: 150,
  XRP: 4,
};
