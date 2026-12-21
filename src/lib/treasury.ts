import { createHash } from "node:crypto";
import { Wallet as EthersWallet } from "ethers";
import * as ecc from "tiny-secp256k1";
import nacl from "tweetnacl";
import { DerivedWallet } from "@/lib/crypto/derivation";
import { canonicalPayload, SignedPayload } from "@/lib/ledger";

export function treasuryAddress(wallet: DerivedWallet, chain: SignedPayload["chain"]): string {
  if (chain === "ETH") return wallet.eth.address;
  if (chain === "CRO") return wallet.cro.address;
  if (chain === "BNB") return wallet.bnb.address;
  if (chain === "BTC") return wallet.btc.address;
  if (chain === "SOL") return wallet.sol.address;
  if (chain === "TRON") return wallet.trx.address;
  if (chain === "DOGE") return wallet.doge.address;
  if (chain === "LTC") return wallet.ltc.address;
  return wallet.xrp.address;
}

export async function signTreasuryPayload(
  wallet: DerivedWallet,
  payload: SignedPayload,
): Promise<string> {
  const message = canonicalPayload(payload);
  if (payload.chain === "ETH" || payload.chain === "CRO" || payload.chain === "BNB") {
    const chainWallet = payload.chain === "ETH" ? wallet.eth : payload.chain === "CRO" ? wallet.cro : wallet.bnb;
    return new EthersWallet(chainWallet.privateKey).signMessage(message);
  }
  if (payload.chain === "TRON") {
    return new EthersWallet(wallet.trx.privateKey).signMessage(message);
  }
  if (payload.chain === "BTC") {
    const digest = createHash("sha256").update(message).digest();
    return Buffer.from(ecc.sign(digest, Buffer.from(wallet.btc.privateKey, "hex"))).toString("hex");
  }
  if (payload.chain === "SOL") {
    const keypair = nacl.sign.keyPair.fromSeed(Buffer.from(wallet.sol.privateKey, "hex"));
    return Buffer.from(nacl.sign.detached(new TextEncoder().encode(message), keypair.secretKey)).toString("hex");
  }
  const chainWallet = payload.chain === "DOGE" ? wallet.doge : payload.chain === "LTC" ? wallet.ltc : wallet.xrp;
  const digest = createHash("sha256").update(message).digest();
  return Buffer.from(ecc.sign(digest, Buffer.from(chainWallet.privateKey, "hex"))).toString("hex");
}
