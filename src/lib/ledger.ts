import { createHash } from "node:crypto";
import { verifyMessage } from "ethers";
import * as ecc from "tiny-secp256k1";
import nacl from "tweetnacl";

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

export function simHash(payload: SignedPayload, signature: string): string {
  return `sim_${createHash("sha256").update(canonicalPayload(payload) + signature).digest("hex")}`;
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
