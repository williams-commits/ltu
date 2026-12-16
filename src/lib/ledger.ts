import { createHash } from "node:crypto";
import { verifyMessage } from "ethers";
import bs58 from "bs58";
import * as ecc from "tiny-secp256k1";
import nacl from "tweetnacl";
import { Asset } from "./constants";

export const NETWORK = "ult-demo-1";

export type SignedPayload = {
  network: typeof NETWORK;
  chain: "ETH" | "CRO" | "BTC" | "SOL";
  from: string;
  to: string;
  asset: "ETH" | "BTC" | "SOL" | "CRO" | "USDC";
  amountBase: string;
  feeBase: string;
  nonce: number;
  ts: string;
};

export function canonicalPayload(payload: SignedPayload): string {
  return JSON.stringify({
    network: payload.network,
    chain: payload.chain,
    from: payload.from,
    to: payload.to,
    asset: payload.asset,
    amountBase: payload.amountBase,
    feeBase: payload.feeBase,
    nonce: payload.nonce,
    ts: payload.ts,
  });
}

function chainForAsset(asset: Asset): SignedPayload["chain"] {
  return asset === "USDC" ? "ETH" : asset;
}

function hashForChain(chain: SignedPayload["chain"], material: string, solanaSignature = false): string {
  const digest = createHash("sha256")
    .update(`ult-demo-1:${chain}:${material}`)
    .digest();
  if (chain === "ETH" || chain === "CRO") return `0x${digest.toString("hex")}`;
  if (chain === "BTC") return digest.toString("hex");
  if (!solanaSignature) return bs58.encode(digest);
  const secondHalf = createHash("sha256").update(`ult-demo-1:${chain}:${material}:signature`).digest();
  return bs58.encode(Buffer.concat([digest, secondHalf]));
}

export function simulatedTransactionHash(
  asset: Asset,
  signedPayload: string,
  signature: string,
): string {
  return hashForChain(chainForAsset(asset), `transaction:${signedPayload}:${signature}`, true);
}

export function simulatedBlockHash(chain: SignedPayload["chain"], material: string): string {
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
    if (payload.chain === "ETH" || payload.chain === "CRO") {
      return verifyMessage(message, signature).toLowerCase() === senderAddress.toLowerCase();
    }
    if (payload.chain === "SOL") {
      if (!publicKey) return false;
      return nacl.sign.detached.verify(
        new TextEncoder().encode(message),
        Uint8Array.from(Buffer.from(signature, "hex")),
        Uint8Array.from(Buffer.from(publicKey, "hex")),
      );
    }
    if (payload.chain === "BTC") {
      if (!publicKey) return false;
      const hash = createHash("sha256").update(message).digest();
      return ecc.verify(hash, Uint8Array.from(Buffer.from(publicKey, "hex")), Uint8Array.from(Buffer.from(signature, "hex")));
    }
  } catch {
    return false;
  }
  return false;
}
