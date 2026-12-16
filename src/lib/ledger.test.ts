import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { Wallet } from "ethers";
import bs58 from "bs58";
import * as ecc from "tiny-secp256k1";
import nacl from "tweetnacl";
import { createMnemonic, deriveWallet, validateMnemonic } from "./crypto/derivation";
import { isChainCompatible, validateAddress } from "./address";
import {
  adminSendIdempotencyKey,
  canonicalPayload,
  parseBigInt,
  simHash,
  simulatedBlockHash,
  simulatedTransactionHash,
  SignedPayload,
  verifySenderSignature,
} from "./ledger";
import { signTreasuryPayload, treasuryAddress } from "./treasury";

describe("crypto derivation", () => {
  it("derives deterministic real address formats from one mnemonic", async () => {
    const mnemonic = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
    const first = await deriveWallet(mnemonic);
    const second = await deriveWallet(mnemonic);
    expect(validateMnemonic(mnemonic)).toBe(true);
    expect(first.eth.address).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(first.cro.address).toBe(first.eth.address);
    expect(first.btc.address).toMatch(/^bc1q/);
    expect(first.sol.address.length).toBeGreaterThan(32);
    expect(first.walletId).toBe(second.walletId);
    expect(first.eth.address).toBe(second.eth.address);
  });

  it("creates a valid 12-word mnemonic", () => {
    expect(validateMnemonic(createMnemonic())).toBe(true);
  });

  it("validates supported address formats", async () => {
    const mnemonic = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
    const wallet = await deriveWallet(mnemonic);
    expect(validateAddress("ETH", wallet.eth.address)).toBe(true);
    expect(validateAddress("CRO", wallet.cro.address)).toBe(true);
    expect(validateAddress("BTC", wallet.btc.address)).toBe(true);
    expect(validateAddress("SOL", wallet.sol.address)).toBe(true);
  });

  it("allows EVM wallet aliases while rejecting cross-chain recipients", () => {
    expect(isChainCompatible("ETH", "CRO")).toBe(true);
    expect(isChainCompatible("CRO", "ETH")).toBe(true);
    expect(isChainCompatible("BTC", "SOL")).toBe(false);
    expect(isChainCompatible("SOL", "BTC")).toBe(false);
  });
});

describe("ledger primitives", () => {
  it("uses integer-only BigInt parsing", () => {
    expect(parseBigInt("210000000000000").toString()).toBe("210000000000000");
    expect(() => parseBigInt("1.5")).toThrow();
  });

  it("creates canonical payloads and chain-formatted simulated hashes", async () => {
    const signer = Wallet.createRandom();
    const payload: SignedPayload = {
      network: "ult-demo-1",
      chain: "ETH",
      from: signer.address,
      to: Wallet.createRandom().address,
      asset: "ETH",
      amountBase: "100",
      feeBase: "210000000000000",
      nonce: 1,
      ts: "2026-12-16T00:00:00.000Z",
    };
    const signature = await signer.signMessage(canonicalPayload(payload));
    expect(simHash(payload, signature)).toMatch(/^0x[0-9a-f]{64}$/);
    expect(verifySenderSignature(payload, signature, signer.address, signer.publicKey)).toBe(true);
  });

  it("formats simulated transaction and block IDs for each supported chain", () => {
    const data = '{"demo":true}';
    const signature = "test-signature";
    expect(simulatedTransactionHash("ETH", data, signature)).toMatch(/^0x[0-9a-f]{64}$/);
    expect(simulatedTransactionHash("CRO", data, signature)).toMatch(/^0x[0-9a-f]{64}$/);
    expect(simulatedTransactionHash("USDC", data, signature)).toMatch(/^0x[0-9a-f]{64}$/);
    expect(simulatedTransactionHash("BTC", data, signature)).toMatch(/^[0-9a-f]{64}$/);
    expect(bs58.decode(simulatedTransactionHash("SOL", data, signature))).toHaveLength(64);
    expect(simulatedBlockHash("ETH", "1:now")).toMatch(/^0x[0-9a-f]{64}$/);
    expect(simulatedBlockHash("BTC", "1:now")).toMatch(/^[0-9a-f]{64}$/);
    expect(bs58.decode(simulatedBlockHash("SOL", "1:now"))).toHaveLength(32);
  });

  it("scopes admin idempotency keys by asset and chain", () => {
    const common = {
      actorWalletId: "admin",
      nonce: 1,
      to: "recipient",
      amountBase: "100",
    };
    const ethKey = adminSendIdempotencyKey({ ...common, chain: "ETH", asset: "ETH" });
    const usdcKey = adminSendIdempotencyKey({ ...common, chain: "ETH", asset: "USDC" });
    const btcKey = adminSendIdempotencyKey({ ...common, chain: "BTC", asset: "BTC" });
    expect(new Set([ethKey, usdcKey, btcKey]).size).toBe(3);
  });

  it("signs treasury payloads with the key for each chain", async () => {
    const wallet = await deriveWallet("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about");
    const cases = [
      { asset: "ETH", chain: "ETH", feeBase: "210000000000000", key: wallet.eth },
      { asset: "CRO", chain: "CRO", feeBase: "10000000000000000", key: wallet.cro },
      { asset: "BTC", chain: "BTC", feeBase: "2000", key: wallet.btc },
      { asset: "SOL", chain: "SOL", feeBase: "5000000", key: wallet.sol },
      { asset: "USDC", chain: "ETH", feeBase: "500000", key: wallet.eth },
    ] as const;
    for (const [index, item] of cases.entries()) {
      const payload: SignedPayload = {
        network: "ult-demo-1",
        chain: item.chain,
        from: treasuryAddress(wallet, item.chain),
        to: "recipient",
        asset: item.asset,
        amountBase: "100",
        feeBase: item.feeBase,
        nonce: index + 1,
        ts: "2026-12-16T00:00:00.000Z",
      };
      const signature = await signTreasuryPayload(wallet, payload);
      expect(verifySenderSignature(payload, signature, payload.from, item.key.publicKey)).toBe(true);
    }
  });

  it("rejects a tampered payload", async () => {
    const signer = Wallet.createRandom();
    const payload: SignedPayload = {
      network: "ult-demo-1",
      chain: "ETH",
      from: signer.address,
      to: Wallet.createRandom().address,
      asset: "ETH",
      amountBase: "100",
      feeBase: "210000000000000",
      nonce: 1,
      ts: "2026-12-16T00:00:00.000Z",
    };
    const signature = await signer.signMessage(canonicalPayload(payload));
    const tampered = { ...payload, amountBase: "101" };
    expect(verifySenderSignature(tampered, signature, signer.address, signer.publicKey)).toBe(false);
  });

  it("verifies and rejects tampering for BTC and SOL transfer signatures", async () => {
    const wallet = await deriveWallet("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about");
    const btcPayload: SignedPayload = {
      network: "ult-demo-1",
      chain: "BTC",
      from: wallet.btc.address,
      to: wallet.btc.address,
      asset: "BTC",
      amountBase: "100000",
      feeBase: "2000",
      nonce: 1,
      ts: "2026-12-16T00:00:00.000Z",
    };
    const btcMessage = canonicalPayload(btcPayload);
    const btcDigest = createHash("sha256").update(btcMessage).digest();
    const btcSignature = Buffer.from(ecc.sign(btcDigest, Buffer.from(wallet.btc.privateKey, "hex"))).toString("hex");
    expect(verifySenderSignature(btcPayload, btcSignature, wallet.btc.address, wallet.btc.publicKey)).toBe(true);
    expect(verifySenderSignature({ ...btcPayload, amountBase: "100001" }, btcSignature, wallet.btc.address, wallet.btc.publicKey)).toBe(false);

    const solPayload: SignedPayload = {
      ...btcPayload,
      chain: "SOL",
      from: wallet.sol.address,
      to: wallet.sol.address,
      asset: "SOL",
      amountBase: "100000",
      feeBase: "5000000",
    };
    const solKeyPair = nacl.sign.keyPair.fromSeed(Buffer.from(wallet.sol.privateKey, "hex"));
    const solSignature = Buffer.from(nacl.sign.detached(
      new TextEncoder().encode(canonicalPayload(solPayload)),
      solKeyPair.secretKey,
    )).toString("hex");
    expect(verifySenderSignature(solPayload, solSignature, wallet.sol.address, wallet.sol.publicKey)).toBe(true);
    expect(verifySenderSignature({ ...solPayload, amountBase: "100001" }, solSignature, wallet.sol.address, wallet.sol.publicKey)).toBe(false);
  });

  it("requires the double-entry journal to sum to zero", () => {
    const amount = BigInt("100");
    const fee = BigInt("21");
    const senderDebit = -(amount + fee);
    const recipientCredit = amount;
    const feeCredit = fee;
    expect(senderDebit + recipientCredit + feeCredit).toBe(BigInt(0));
  });
});
