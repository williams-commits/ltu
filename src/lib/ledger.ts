import { createHash } from "node:crypto";
import { getBytes } from "ethers";
import { verifyMessage } from "ethers";
import bs58 from "bs58";
import bs58check from "bs58check";
import * as ecc from "tiny-secp256k1";
import nacl from "tweetnacl";
import { Asset, Chain } from "./constants";

export const NETWORK = "ult-demo-1";

export type SignedPayload = {
  network: typeof NETWORK;
  chain: Chain;
  from: string;
  to: string;
  asset: Asset;
  amountBase: string;
  feeBase: string;
  nonce: number;
  ts: string;
  swap?: {
    quoteId: string;
    fromAsset: Asset;
    toAsset: Asset;
    amountInBase: string;
    amountOutBase: string;
  };
  earn?: {
    action: "DEPOSIT" | "WITHDRAW" | "CLAIM";
    positionId?: string;
    asset: Asset;
    amountBase: string;
  };
};

export function canonicalPayload(payload: SignedPayload): string {
  const canonical: Record<string, unknown> = {
    network: payload.network,
    chain: payload.chain,
    from: payload.from,
    to: payload.to,
    asset: payload.asset,
    amountBase: payload.amountBase,
    feeBase: payload.feeBase,
    nonce: payload.nonce,
    ts: payload.ts,
  };
  if (payload.swap) canonical.swap = payload.swap;
  if (payload.earn) canonical.earn = payload.earn;
  return JSON.stringify(canonical);
}

const ASSET_CHAINS: Record<Asset, Chain> = {
  ETH: "ETH",
  BTC: "BTC",
  SOL: "SOL",
  CRO: "CRO",
  USDC: "ETH",
  BNB: "BNB",
  USDT_ETH: "ETH",
  USDT_SOL: "SOL",
  USDT_BNB: "BNB",
  TRX: "TRON",
  USDT_TRON: "TRON",
  DOGE: "DOGE",
  LTC: "LTC",
  XRP: "XRP",
  LINK: "ETH",
  UNI: "ETH",
  PUMP: "SOL",
  WLFI: "ETH",
  PAXG: "ETH",
  XAUT: "ETH",
  ONDO: "ETH",
  AAVE: "ETH",
  MKR: "ETH",
  COMP: "ETH",
  CRV: "ETH",
  ONEINCH: "ETH",
  PEPE: "ETH",
};

function hashForChain(chain: Chain, material: string, solanaSignature = false): string {
  const digest = createHash("sha256")
    .update(`ult-demo-1:${chain}:${material}`)
    .digest();
  if (chain === "ETH" || chain === "CRO" || chain === "BNB") return `0x${digest.toString("hex")}`;
  if (chain !== "SOL") return digest.toString("hex");
  if (!solanaSignature) return bs58.encode(digest);
  const secondHalf = createHash("sha256").update(`ult-demo-1:${chain}:${material}:signature`).digest();
  return bs58.encode(Buffer.concat([digest, secondHalf]));
}

export function simulatedTransactionHash(
  asset: Asset,
  signedPayload: string,
  signature: string,
): string {
  return hashForChain(ASSET_CHAINS[asset], `transaction:${signedPayload}:${signature}`, true);
}

export function simulatedBlockHash(chain: Chain, material: string): string {
  return hashForChain(chain, `block:${material}`);
}

export function simHash(payload: SignedPayload, signature: string): string {
  return simulatedTransactionHash(payload.asset, canonicalPayload(payload), signature);
}

export function adminSendIdempotencyKey(input: {
  actorWalletId: string;
  chain: SignedPayload["chain"];
  asset: Asset;
  nonce: number;
  to: string;
  amountBase: string;
}): string {
  return `admin:${input.actorWalletId}:${input.chain}:${input.asset}:${input.nonce}:${input.to}:${input.amountBase}`;
}

export function parseBigInt(value: string, name = "amount"): bigint {
  if (!/^\d+$/.test(value)) throw new Error(`${name} must be an unsigned base-unit integer`);
  return BigInt(value);
}

export function verifySenderSignature(
  payload: SignedPayload,
  signature: string,
  senderAddress: string,
  publicKey?: string | null,
): boolean {
  const message = canonicalPayload(payload);
  if (payload.network !== NETWORK) return false;
  try {
    if (payload.chain === "ETH" || payload.chain === "CRO" || payload.chain === "BNB") {
      return verifyMessage(message, signature).toLowerCase() === senderAddress.toLowerCase();
    }
    if (payload.chain === "TRON") {
      const recovered = getBytes(verifyMessage(message, signature));
      const tronAddress = bs58check.encode(Buffer.concat([Buffer.from([0x41]), Buffer.from(recovered)]));
      return tronAddress === senderAddress;
    }
    if (payload.chain === "SOL") {
      if (!publicKey) return false;
      return nacl.sign.detached.verify(
        new TextEncoder().encode(message),
        Uint8Array.from(Buffer.from(signature, "hex")),
        Uint8Array.from(Buffer.from(publicKey, "hex")),
      );
    }
    if (payload.chain === "BTC" || payload.chain === "DOGE" || payload.chain === "LTC" || payload.chain === "XRP") {
      if (!publicKey) return false;
      const hash = createHash("sha256").update(message).digest();
      return ecc.verify(hash, Uint8Array.from(Buffer.from(publicKey, "hex")), Uint8Array.from(Buffer.from(signature, "hex")));
    }
  } catch {
    return false;
  }
  return false;
}
