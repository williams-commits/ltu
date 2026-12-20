import { ASSET_DECIMALS, type Asset } from "@/lib/constants";
import type { ExplorerChain } from "@/lib/explorer-networks";

type NativeAssetMetadata = {
  chain: ExplorerChain;
  kind: "native";
  symbol: Asset;
  decimals: number;
};

type TokenAssetMetadata = {
  chain: ExplorerChain;
  kind: "token";
  symbol: Asset;
  decimals: number;
  standard: "ERC-20";
  contractAddress: string;
};

export const ASSET_METADATA: Record<Asset, NativeAssetMetadata | TokenAssetMetadata> = {
  BTC: { chain: "BTC", kind: "native", symbol: "BTC", decimals: ASSET_DECIMALS.BTC },
  ETH: { chain: "ETH", kind: "native", symbol: "ETH", decimals: ASSET_DECIMALS.ETH },
  USDC: {
    chain: "ETH",
    kind: "token",
    symbol: "USDC",
    decimals: ASSET_DECIMALS.USDC,
    standard: "ERC-20",
    contractAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  },
  CRO: { chain: "CRO", kind: "native", symbol: "CRO", decimals: ASSET_DECIMALS.CRO },
  SOL: { chain: "SOL", kind: "native", symbol: "SOL", decimals: ASSET_DECIMALS.SOL },
};

export const SUPPORTED_ASSETS = Object.keys(ASSET_METADATA) as [Asset, ...Asset[]];

export function getAssetsForChain(chain: ExplorerChain): Asset[] {
  return SUPPORTED_ASSETS.filter((asset) => ASSET_METADATA[asset].chain === chain);
}
