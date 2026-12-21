import { ASSET_DECIMALS, type Asset, type Chain } from "@/lib/constants";
import type { ExplorerChain } from "@/lib/explorer-networks";

type NativeAssetMetadata = {
  chain: Chain;
  kind: "native";
  symbol: Asset;
  displayName: string;
  decimals: number;
};

type TokenAssetMetadata = {
  chain: Chain;
  kind: "token";
  symbol: "USDC" | "USDT";
  displayName: string;
  decimals: number;
  standard: "ERC-20" | "BEP-20" | "SPL" | "TRC-20";
  contractAddress: string;
};

export const ASSET_METADATA: Record<Asset, NativeAssetMetadata | TokenAssetMetadata> = {
  BTC: { chain: "BTC", kind: "native", symbol: "BTC", displayName: "Bitcoin", decimals: ASSET_DECIMALS.BTC },
  ETH: { chain: "ETH", kind: "native", symbol: "ETH", displayName: "Ethereum", decimals: ASSET_DECIMALS.ETH },
  USDC: {
    chain: "ETH",
    kind: "token",
    symbol: "USDC",
    displayName: "USD Coin · Ethereum",
    decimals: ASSET_DECIMALS.USDC,
    standard: "ERC-20",
    contractAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  },
  CRO: { chain: "CRO", kind: "native", symbol: "CRO", displayName: "Cronos", decimals: ASSET_DECIMALS.CRO },
  SOL: { chain: "SOL", kind: "native", symbol: "SOL", displayName: "Solana", decimals: ASSET_DECIMALS.SOL },
  BNB: { chain: "BNB", kind: "native", symbol: "BNB", displayName: "BNB", decimals: ASSET_DECIMALS.BNB },
  USDT_ETH: {
    chain: "ETH",
    kind: "token",
    symbol: "USDT",
    displayName: "USDT · ETH",
    decimals: ASSET_DECIMALS.USDT_ETH,
    standard: "ERC-20",
    contractAddress: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
  },
  USDT_SOL: {
    chain: "SOL",
    kind: "token",
    symbol: "USDT",
    displayName: "USDT · SOL",
    decimals: ASSET_DECIMALS.USDT_SOL,
    standard: "SPL",
    contractAddress: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  },
  USDT_BNB: {
    chain: "BNB",
    kind: "token",
    symbol: "USDT",
    displayName: "USDT · BNB",
    decimals: ASSET_DECIMALS.USDT_BNB,
    standard: "BEP-20",
    contractAddress: "0x55d398326f99059fF775485246999027B3197955",
  },
  TRX: { chain: "TRON", kind: "native", symbol: "TRX", displayName: "TRON", decimals: ASSET_DECIMALS.TRX },
  USDT_TRON: {
    chain: "TRON",
    kind: "token",
    symbol: "USDT",
    displayName: "USDT · Tron",
    decimals: ASSET_DECIMALS.USDT_TRON,
    standard: "TRC-20",
    contractAddress: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
  },
  DOGE: { chain: "DOGE", kind: "native", symbol: "DOGE", displayName: "Dogecoin", decimals: ASSET_DECIMALS.DOGE },
  LTC: { chain: "LTC", kind: "native", symbol: "LTC", displayName: "Litecoin", decimals: ASSET_DECIMALS.LTC },
  XRP: { chain: "XRP", kind: "native", symbol: "XRP", displayName: "XRP Ledger", decimals: ASSET_DECIMALS.XRP },
};

export const SUPPORTED_ASSETS = Object.keys(ASSET_METADATA) as [Asset, ...Asset[]];

export function getAssetsForChain(chain: ExplorerChain | Chain): Asset[] {
  return SUPPORTED_ASSETS.filter((asset) => ASSET_METADATA[asset].chain === chain);
}

export function isAsset(value: string): value is Asset {
  return Object.prototype.hasOwnProperty.call(ASSET_METADATA, value);
}

export function getAssetSymbol(asset: string): string {
  return isAsset(asset) ? ASSET_METADATA[asset].symbol : asset;
}

export function getAssetName(asset: Asset): string {
  return ASSET_METADATA[asset].displayName;
}
