import { ASSET_METADATA } from "@/lib/asset-metadata";
import type { Asset } from "@/lib/constants";

export const EXPLORER_NETWORKS = {
  ETH: {
    name: "Ethereum",
    addressFormat: "EVM hex address · 0x",
    blockLabel: "Block",
    heightLabel: "Block height",
    transactionIdLabel: "Transaction hash",
    supportsConfirmations: true,
  },
  BTC: {
    name: "Bitcoin",
    addressFormat: "BIP-84 Native SegWit · bc1q",
    blockLabel: "Block",
    heightLabel: "Block height",
    transactionIdLabel: "Transaction ID (TxID)",
    supportsConfirmations: true,
  },
  SOL: {
    name: "Solana",
    addressFormat: "Ed25519 public key · Base58",
    blockLabel: "Slot",
    heightLabel: "Slot",
    transactionIdLabel: "Signature",
    supportsConfirmations: false,
  },
  CRO: {
    name: "Cronos",
    addressFormat: "EVM-compatible hex address · 0x",
    blockLabel: "Block",
    heightLabel: "Block height",
    transactionIdLabel: "Transaction hash",
    supportsConfirmations: true,
  },
} as const;

export type ExplorerChain = keyof typeof EXPLORER_NETWORKS;

export function isExplorerChain(chain: string): chain is ExplorerChain {
  return Object.prototype.hasOwnProperty.call(EXPLORER_NETWORKS, chain);
}

export function getExplorerNetwork(chain: string) {
  return isExplorerChain(chain) ? EXPLORER_NETWORKS[chain] : null;
}

export function getExplorerChainForAsset(asset: string): ExplorerChain | null {
  if (!Object.prototype.hasOwnProperty.call(ASSET_METADATA, asset)) return null;
  return ASSET_METADATA[asset as Asset].chain;
}
