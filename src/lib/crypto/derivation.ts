import * as bip39 from "bip39";
import { HDNodeWallet, Mnemonic, SigningKey, getBytes, keccak256 } from "ethers";
import { BIP32Factory } from "bip32";
import * as ecc from "tiny-secp256k1";
import * as bitcoin from "bitcoinjs-lib";
import { derivePath } from "ed25519-hd-key";
import bs58 from "bs58";
import bs58check from "bs58check";
import { encodeAccountID } from "ripple-address-codec";
import nacl from "tweetnacl";

export type DerivedWallet = {
  mnemonic: string;
  walletId: string;
  eth: { address: string; path: string; publicKey: string; privateKey: string };
  cro: { address: string; path: string; publicKey: string; privateKey: string };
  bnb: { address: string; path: string; publicKey: string; privateKey: string };
  btc: { address: string; path: string; publicKey: string; privateKey: string };
  sol: { address: string; path: string; publicKey: string; privateKey: string };
  trx: { address: string; path: string; publicKey: string; privateKey: string };
  doge: { address: string; path: string; publicKey: string; privateKey: string };
  ltc: { address: string; path: string; publicKey: string; privateKey: string };
  xrp: { address: string; path: string; publicKey: string; privateKey: string };
};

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
  const bnbAddress = ethAddress;

  const bip32 = BIP32Factory(ecc);
  const btcRoot = bip32.fromSeed(Buffer.from(seed));
  const btcNode = btcRoot.derivePath("m/84'/0'/0'/0/0");
  if (!btcNode.privateKey || !btcNode.publicKey) throw new Error("BTC derivation failed");
  const btcAddress = bitcoin.payments.p2wpkh({
    pubkey: Buffer.from(btcNode.publicKey),
  }).address;
  if (!btcAddress) throw new Error("BTC address derivation failed");

  const dogeNode = btcRoot.derivePath("m/44'/3'/0'/0/0");
  if (!dogeNode.privateKey || !dogeNode.publicKey) throw new Error("DOGE derivation failed");
  const dogeAddress = bitcoin.payments.p2pkh({
    pubkey: Buffer.from(dogeNode.publicKey),
    network: DOGECOIN_NETWORK,
  }).address;
  if (!dogeAddress) throw new Error("DOGE address derivation failed");

  const ltcNode = btcRoot.derivePath("m/84'/2'/0'/0/0");
  if (!ltcNode.privateKey || !ltcNode.publicKey) throw new Error("LTC derivation failed");
  const ltcAddress = bitcoin.payments.p2wpkh({
    pubkey: Buffer.from(ltcNode.publicKey),
    network: LITECOIN_NETWORK,
  }).address;
  if (!ltcAddress) throw new Error("LTC address derivation failed");

  const trxNode = HDNodeWallet.fromMnemonic(
    Mnemonic.fromPhrase(normalized),
    "m/44'/195'/0'/0/0",
  );
  const trxPublicKey = SigningKey.computePublicKey(trxNode.privateKey, false);
  const trxAccount = getBytes(keccak256(`0x${trxPublicKey.slice(4)}`)).slice(-20);
  const trxAddress = bs58check.encode(Buffer.concat([Buffer.from([0x41]), Buffer.from(trxAccount)]));

  const xrpNode = btcRoot.derivePath("m/44'/144'/0'/0/0");
  if (!xrpNode.privateKey || !xrpNode.publicKey) throw new Error("XRP derivation failed");
  const xrpPublicKey = Buffer.from(xrpNode.publicKey);
  const xrpAccountId = bitcoin.crypto.ripemd160(bitcoin.crypto.sha256(xrpPublicKey));
  const xrpAddress = encodeAccountID(xrpAccountId);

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
    bnb: {
      address: bnbAddress,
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
    trx: {
      address: trxAddress,
      path: "m/44'/195'/0'/0/0",
      publicKey: trxPublicKey,
      privateKey: trxNode.privateKey,
    },
    doge: {
      address: dogeAddress,
      path: "m/44'/3'/0'/0/0",
      publicKey: Buffer.from(dogeNode.publicKey).toString("hex"),
      privateKey: Buffer.from(dogeNode.privateKey).toString("hex"),
    },
    ltc: {
      address: ltcAddress,
      path: "m/84'/2'/0'/0/0",
      publicKey: Buffer.from(ltcNode.publicKey).toString("hex"),
      privateKey: Buffer.from(ltcNode.privateKey).toString("hex"),
    },
    xrp: {
      address: xrpAddress,
      path: "m/44'/144'/0'/0/0",
      publicKey: xrpPublicKey.toString("hex"),
      privateKey: Buffer.from(xrpNode.privateKey).toString("hex"),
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
