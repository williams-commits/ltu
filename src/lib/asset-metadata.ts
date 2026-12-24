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
  symbol: string;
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
    displayName: "USDC",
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
    displayName: "USDT",
    decimals: ASSET_DECIMALS.USDT_ETH,
    standard: "ERC-20",
    contractAddress: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
  },
  USDT_SOL: {
    chain: "SOL",
    kind: "token",
    symbol: "USDT",
    displayName: "USDT",
    decimals: ASSET_DECIMALS.USDT_SOL,
    standard: "SPL",
    contractAddress: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  },
  USDT_BNB: {
    chain: "BNB",
    kind: "token",
    symbol: "USDT",
    displayName: "USDT",
    decimals: ASSET_DECIMALS.USDT_BNB,
    standard: "BEP-20",
    contractAddress: "0x55d398326f99059fF775485246999027B3197955",
  },
  TRX: { chain: "TRON", kind: "native", symbol: "TRX", displayName: "TRON", decimals: ASSET_DECIMALS.TRX },
  USDT_TRON: {
    chain: "TRON",
    kind: "token",
    symbol: "USDT",
    displayName: "USDT",
    decimals: ASSET_DECIMALS.USDT_TRON,
    standard: "TRC-20",
    contractAddress: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
  },
  DOGE: { chain: "DOGE", kind: "native", symbol: "DOGE", displayName: "Dogecoin", decimals: ASSET_DECIMALS.DOGE },
  LTC: { chain: "LTC", kind: "native", symbol: "LTC", displayName: "Litecoin", decimals: ASSET_DECIMALS.LTC },
  XRP: { chain: "XRP", kind: "native", symbol: "XRP", displayName: "XRP Ledger", decimals: ASSET_DECIMALS.XRP },
  LINK: { chain: "ETH", kind: "token", symbol: "LINK", displayName: "Chainlink", decimals: ASSET_DECIMALS.LINK, standard: "ERC-20", contractAddress: "0x514910771af9ca656af840dff83e8264ecf986ca" },
  UNI: { chain: "ETH", kind: "token", symbol: "UNI", displayName: "Uniswap", decimals: ASSET_DECIMALS.UNI, standard: "ERC-20", contractAddress: "0x1f9840a85d5af5bf1d1762f925bdaddc4201f984" },
  PUMP: { chain: "SOL", kind: "token", symbol: "PUMP", displayName: "Pump.fun", decimals: ASSET_DECIMALS.PUMP, standard: "SPL", contractAddress: "pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn" },
  WLFI: { chain: "ETH", kind: "token", symbol: "WLFI", displayName: "World Liberty Financial", decimals: ASSET_DECIMALS.WLFI, standard: "ERC-20", contractAddress: "0xda5e1988097297dcdc1f90d4dfe7909e847cbef6" },
  PAXG: { chain: "ETH", kind: "token", symbol: "PAXG", displayName: "PAX Gold", decimals: ASSET_DECIMALS.PAXG, standard: "ERC-20", contractAddress: "0x45804880de22913dafe09f4980848ece6ecbaf78" },
  XAUT: { chain: "ETH", kind: "token", symbol: "XAUT", displayName: "Tether Gold", decimals: ASSET_DECIMALS.XAUT, standard: "ERC-20", contractAddress: "0x68749665ff8d2d112fa859aa293f07a622782f38" },
  ONDO: { chain: "ETH", kind: "token", symbol: "ONDO", displayName: "Ondo", decimals: ASSET_DECIMALS.ONDO, standard: "ERC-20", contractAddress: "0xfaba6f8e4a5e8ab82f62fe7c39859fa577269be3" },
  AAVE: { chain: "ETH", kind: "token", symbol: "AAVE", displayName: "Aave", decimals: ASSET_DECIMALS.AAVE, standard: "ERC-20", contractAddress: "0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9" },
  MKR: { chain: "ETH", kind: "token", symbol: "MKR", displayName: "Maker", decimals: ASSET_DECIMALS.MKR, standard: "ERC-20", contractAddress: "0x9f8f72aa9304c8b593d555f12ef6589cc3a579a2" },
  COMP: { chain: "ETH", kind: "token", symbol: "COMP", displayName: "Compound", decimals: ASSET_DECIMALS.COMP, standard: "ERC-20", contractAddress: "0xc00e94cb662c3520282e6f5717214004a7f26888" },
  CRV: { chain: "ETH", kind: "token", symbol: "CRV", displayName: "Curve DAO", decimals: ASSET_DECIMALS.CRV, standard: "ERC-20", contractAddress: "0xd533a949740bb3306d119cc777fa900ba034cd52" },
  ONEINCH: { chain: "ETH", kind: "token", symbol: "1INCH", displayName: "1inch", decimals: ASSET_DECIMALS.ONEINCH, standard: "ERC-20", contractAddress: "0x111111111117dc0aa78b770fa6a738034120c302" },
  PEPE: { chain: "ETH", kind: "token", symbol: "PEPE", displayName: "Pepe", decimals: ASSET_DECIMALS.PEPE, standard: "ERC-20", contractAddress: "0x6982508145454ce325ddbe47a25d4ec3d2311933" },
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

const NETWORK_SPECIFIC_DISPLAY_SYMBOLS: Partial<Record<Asset, string>> = {
  USDT_ETH: "USDT",
  USDT_SOL: "USDT",
  USDT_BNB: "USDT",
  USDT_TRON: "USDT",
};

export function getAssetDisplaySymbol(asset: string): string {
  if (!isAsset(asset)) return asset;
  return NETWORK_SPECIFIC_DISPLAY_SYMBOLS[asset] ?? ASSET_METADATA[asset].symbol;
}

export function getAssetDisplayName(asset: string): string {
  if (!isAsset(asset)) return asset;
  const displaySymbol = getAssetDisplaySymbol(asset);
  return displaySymbol === ASSET_METADATA[asset].symbol ? ASSET_METADATA[asset].displayName : displaySymbol;
}

export function getAssetName(asset: Asset): string {
  return ASSET_METADATA[asset].displayName;
}
