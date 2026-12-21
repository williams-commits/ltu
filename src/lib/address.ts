import { getAddress, isAddress } from "ethers";
import * as bitcoin from "bitcoinjs-lib";
import bs58check from "bs58check";
import { isValidClassicAddress } from "ripple-address-codec";
import { PublicKey } from "@solana/web3.js";
import type { Chain } from "@/lib/constants";

export type NetworkChain = Chain;

const LITECOIN_NETWORK: bitcoin.Network = {
  messagePrefix: "\x19Litecoin Signed Message:\n",
  bech32: "ltc",
  bip32: { public: 0x019da462, private: 0x019d9cfe },
  pubKeyHash: 0x30,
  scriptHash: 0x32,
  wif: 0xb0,
};

const DOGECOIN_NETWORK: bitcoin.Network = {
  messagePrefix: "\x19Dogecoin Signed Message:\n",
  bech32: "doge",
  bip32: { public: 0x02facafd, private: 0x02fac398 },
  pubKeyHash: 0x1e,
  scriptHash: 0x16,
  wif: 0x9e,
};

export function compatibleWalletChains(chain: NetworkChain): NetworkChain[] {
  return chain === "ETH" || chain === "CRO" || chain === "BNB"
    ? ["ETH", "CRO", "BNB"]
    : [chain];
}

export function isChainCompatible(chain: NetworkChain, walletChain: NetworkChain): boolean {
  return compatibleWalletChains(chain).includes(walletChain);
}

function isBitcoinAddress(address: string, network: bitcoin.Network): boolean {
  try {
    bitcoin.address.toOutputScript(address, network);
    return true;
  } catch {
    return false;
  }
}

function isDogecoinAddress(address: string): boolean {
  try {
    const script = bitcoin.address.toOutputScript(address, DOGECOIN_NETWORK);
    return script.length === 25 || script.length === 23;
  } catch {
    return false;
  }
}

function isTronAddress(address: string): boolean {
  try {
    const decoded = bs58check.decode(address);
    return decoded.length === 21 && decoded[0] === 0x41;
  } catch {
    return false;
  }
}

export function validateAddress(chain: NetworkChain, address: string): boolean {
  if (chain === "ETH" || chain === "CRO" || chain === "BNB") {
    if (!isAddress(address)) return false;
    if (address !== address.toLowerCase() && address !== getAddress(address)) return false;
    return true;
  }
  if (chain === "BTC") return isBitcoinAddress(address, bitcoin.networks.bitcoin);
  if (chain === "LTC") return isBitcoinAddress(address, LITECOIN_NETWORK);
  if (chain === "DOGE") return isDogecoinAddress(address);
  if (chain === "TRON") return isTronAddress(address);
  if (chain === "XRP") return isValidClassicAddress(address);
  try {
    new PublicKey(address);
    return true;
  } catch {
    return false;
  }
}
