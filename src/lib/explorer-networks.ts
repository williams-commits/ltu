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
    addressUrl: (address: string) => `https://etherscan.io/address/${encodeURIComponent(address)}`,
    transactionUrl: (id: string) => `https://etherscan.io/tx/${encodeURIComponent(id)}`,
  },
  BTC: {
    name: "Bitcoin",
    addressFormat: "BIP-84 Native SegWit · bc1q",
    blockLabel: "Block",
    heightLabel: "Block height",
    transactionIdLabel: "Transaction ID (TxID)",
    supportsConfirmations: true,
    addressUrl: (address: string) => `https://mempool.space/address/${encodeURIComponent(address)}`,
    transactionUrl: (id: string) => `https://mempool.space/tx/${encodeURIComponent(id)}`,
  },
  SOL: {
    name: "Solana",
    addressFormat: "Ed25519 public key · Base58",
    blockLabel: "Slot",
    heightLabel: "Slot",
    transactionIdLabel: "Signature",
    supportsConfirmations: false,
    addressUrl: (address: string) => `https://explorer.solana.com/address/${encodeURIComponent(address)}`,
    transactionUrl: (id: string) => `https://explorer.solana.com/tx/${encodeURIComponent(id)}`,
  },
  CRO: {
    name: "Cronos",
    addressFormat: "EVM-compatible hex address · 0x",
    blockLabel: "Block",
    heightLabel: "Block height",
    transactionIdLabel: "Transaction hash",
    supportsConfirmations: true,
    addressUrl: (address: string) => `https://cronoscan.com/address/${encodeURIComponent(address)}`,
    transactionUrl: (id: string) => `https://cronoscan.com/tx/${encodeURIComponent(id)}`,
  },
  BNB: {
    name: "BNB Smart Chain",
    addressFormat: "EVM-compatible hex address · 0x",
    blockLabel: "Block",
    heightLabel: "Block height",
    transactionIdLabel: "Transaction hash",
    supportsConfirmations: true,
    addressUrl: (address: string) => `https://bscscan.com/address/${encodeURIComponent(address)}`,
    transactionUrl: (id: string) => `https://bscscan.com/tx/${encodeURIComponent(id)}`,
  },
  TRON: {
    name: "Tron",
    addressFormat: "Base58Check address · T",
    blockLabel: "Block",
    heightLabel: "Block height",
    transactionIdLabel: "Transaction ID",
    supportsConfirmations: true,
    addressUrl: (address: string) => `https://tronscan.org/#/address/${encodeURIComponent(address)}`,
    transactionUrl: (id: string) => `https://tronscan.org/#/transaction/${encodeURIComponent(id)}`,
  },
  DOGE: {
    name: "Dogecoin",
    addressFormat: "Legacy P2PKH address · D",
    blockLabel: "Block",
    heightLabel: "Block height",
    transactionIdLabel: "Transaction ID (TxID)",
    supportsConfirmations: true,
    addressUrl: (address: string) => `https://blockchair.com/dogecoin/address/${encodeURIComponent(address)}`,
    transactionUrl: (id: string) => `https://blockchair.com/dogecoin/transaction/${encodeURIComponent(id)}`,
  },
  LTC: {
    name: "Litecoin",
    addressFormat: "Native SegWit · ltc1",
    blockLabel: "Block",
    heightLabel: "Block height",
    transactionIdLabel: "Transaction ID (TxID)",
    supportsConfirmations: true,
    addressUrl: (address: string) => `https://blockchair.com/litecoin/address/${encodeURIComponent(address)}`,
    transactionUrl: (id: string) => `https://blockchair.com/litecoin/transaction/${encodeURIComponent(id)}`,
  },
  XRP: {
    name: "XRP Ledger",
    addressFormat: "Classic address · r",
    blockLabel: "Ledger",
    heightLabel: "Ledger index",
    transactionIdLabel: "Transaction hash",
    supportsConfirmations: true,
    addressUrl: (address: string) => `https://xrpscan.com/account/${encodeURIComponent(address)}`,
    transactionUrl: (id: string) => `https://xrpscan.com/tx/${encodeURIComponent(id)}`,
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
