import * as bip39 from "bip39";
import { HDNodeWallet, Mnemonic } from "ethers";
import { BIP32Factory } from "bip32";
import * as ecc from "tiny-secp256k1";
import * as bitcoin from "bitcoinjs-lib";
import { derivePath } from "ed25519-hd-key";
import bs58 from "bs58";
import nacl from "tweetnacl";

export type DerivedWallet = {
  mnemonic: string;
  walletId: string;
  eth: { address: string; path: string; publicKey: string; privateKey: string };
  cro: { address: string; path: string; publicKey: string; privateKey: string };
  btc: { address: string; path: string; publicKey: string; privateKey: string };
  sol: { address: string; path: string; publicKey: string; privateKey: string };
};

export function createMnemonic(): string {
  return bip39.generateMnemonic(128);
}

export function validateMnemonic(mnemonic: string): boolean {
  return bip39.validateMnemonic(mnemonic.trim());
}

export async function deriveWallet(mnemonic: string): Promise<DerivedWallet> {
  if (!validateMnemonic(mnemonic)) throw new Error("Invalid mnemonic");
  const normalized = mnemonic.trim().toLowerCase();
  const seed = await bip39.mnemonicToSeed(normalized);

  const ethNode = HDNodeWallet.fromMnemonic(
    Mnemonic.fromPhrase(normalized),
    "m/44'/60'/0'/0/0",
  );
  const ethAddress = ethNode.address;
  const croAddress = ethAddress;

  const bip32 = BIP32Factory(ecc);
  const btcRoot = bip32.fromSeed(Buffer.from(seed));
  const btcNode = btcRoot.derivePath("m/84'/0'/0'/0/0");
  if (!btcNode.privateKey || !btcNode.publicKey) throw new Error("BTC derivation failed");
  const btcAddress = bitcoin.payments.p2wpkh({
    pubkey: Buffer.from(btcNode.publicKey),
  }).address;
  if (!btcAddress) throw new Error("BTC address derivation failed");

  const solSeed = derivePath("m/44'/501'/0'/0'", seed.toString("hex")).key;
  const solKeypair = nacl.sign.keyPair.fromSeed(Uint8Array.from(solSeed));
  const solAddress = bs58.encode(Buffer.from(solKeypair.publicKey));

  const walletId = await walletIdFromEthAddress(ethAddress);
  return {
    mnemonic: normalized,
    walletId,
    eth: {
      address: ethAddress,
      path: "m/44'/60'/0'/0/0",
      publicKey: ethNode.publicKey,
      privateKey: ethNode.privateKey,
    },
    cro: {
      address: croAddress,
      path: "m/44'/60'/0'/0/0",
      publicKey: ethNode.publicKey,
      privateKey: ethNode.privateKey,
    },
    btc: {
      address: btcAddress,
      path: "m/84'/0'/0'/0/0",
      publicKey: Buffer.from(btcNode.publicKey).toString("hex"),
      privateKey: Buffer.from(btcNode.privateKey).toString("hex"),
    },
    sol: {
      address: solAddress,
      path: "m/44'/501'/0'/0'",
      publicKey: Buffer.from(solKeypair.publicKey).toString("hex"),
      privateKey: Buffer.from(solSeed).toString("hex"),
    },
  };
}

export async function walletIdFromEthAddress(address: string): Promise<string> {
  const normalized = address.toLowerCase();
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`ult-demo-1:${normalized}`),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
