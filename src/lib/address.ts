import { getAddress, isAddress } from "ethers";
import * as bitcoin from "bitcoinjs-lib";
import { PublicKey } from "@solana/web3.js";

export type NetworkChain = "ETH" | "CRO" | "BTC" | "SOL";

export function compatibleWalletChains(chain: NetworkChain): NetworkChain[] {
  return chain === "ETH" || chain === "CRO" ? ["ETH", "CRO"] : [chain];
}

export function isChainCompatible(chain: NetworkChain, walletChain: NetworkChain): boolean {
  return compatibleWalletChains(chain).includes(walletChain);
}

export function validateAddress(chain: NetworkChain, address: string): boolean {
  if (chain === "ETH" || chain === "CRO") {
    if (!isAddress(address)) return false;
    if (address !== address.toLowerCase() && address !== getAddress(address)) return false;
    return true;
  }
  if (chain === "BTC") {
    try {
      const decoded = bitcoin.address.fromBech32(address);
      return decoded.prefix === "bc" && decoded.data.length >= 20;
    } catch {
      return false;
    }
  }
  try {
    new PublicKey(address);
    return true;
  } catch {
    return false;
  }
}
