import { getAddress, isAddress } from "ethers";
import * as bitcoin from "bitcoinjs-lib";
import { PublicKey } from "@solana/web3.js";

export function isChainCompatible(chain: "ETH" | "CRO" | "BTC" | "SOL", walletChain: "ETH" | "CRO" | "BTC" | "SOL"): boolean {
  return chain === walletChain || ((chain === "ETH" || chain === "CRO") && (walletChain === "ETH" || walletChain === "CRO"));
}

export function validateAddress(chain: "ETH" | "CRO" | "BTC" | "SOL", address: string): boolean {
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
