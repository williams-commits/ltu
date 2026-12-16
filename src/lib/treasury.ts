import { createHash } from "node:crypto";
import { Wallet as EthersWallet } from "ethers";
import * as ecc from "tiny-secp256k1";
import nacl from "tweetnacl";
import { DerivedWallet } from "@/lib/crypto/derivation";
import { canonicalPayload, SignedPayload } from "@/lib/ledger";

export function treasuryAddress(wallet: DerivedWallet, chain: SignedPayload["chain"]): string {
  if (chain === "ETH") return wallet.eth.address;
  if (chain === "CRO") return wallet.cro.address;
  if (chain === "BTC") return wallet.btc.address;
  return wallet.sol.address;
}

export async function signTreasuryPayload(
  wallet: DerivedWallet,
  payload: SignedPayload,
): Promise<string> {
  const message = canonicalPayload(payload);
  if (payload.chain === "ETH" || payload.chain === "CRO") {
    const chainWallet = payload.chain === "ETH" ? wallet.eth : wallet.cro;
    return new EthersWallet(chainWallet.privateKey).signMessage(message);
  }
  if (payload.chain === "BTC") {
    const digest = createHash("sha256").update(message).digest();
    return Buffer.from(ecc.sign(digest, Buffer.from(wallet.btc.privateKey, "hex"))).toString("hex");
  }
  const keypair = nacl.sign.keyPair.fromSeed(Buffer.from(wallet.sol.privateKey, "hex"));
  return Buffer.from(nacl.sign.detached(new TextEncoder().encode(message), keypair.secretKey)).toString("hex");
}
