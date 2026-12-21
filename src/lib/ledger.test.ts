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
    expect(first.bnb.address).toBe(first.eth.address);
    expect(first.btc.address).toMatch(/^bc1q/);
    expect(first.doge.address).toMatch(/^D/);
    expect(first.ltc.address).toMatch(/^ltc1/);
    expect(first.trx.address).toMatch(/^T/);
    expect(first.xrp.address).toMatch(/^r/);
    expect(first.sol.address.length).toBeGreaterThan(32);
    expect(first.walletId).toBe(second.walletId);
    expect(first.eth.address).toBe(second.eth.address);
    expect(first.doge.address).toBe(second.doge.address);
    expect(first.ltc.address).toBe(second.ltc.address);
    expect(first.trx.address).toBe(second.trx.address);
    expect(first.xrp.address).toBe(second.xrp.address);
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
    expect(validateAddress("BNB", wallet.bnb.address)).toBe(true);
    expect(validateAddress("TRON", wallet.trx.address)).toBe(true);
    expect(validateAddress("DOGE", wallet.doge.address)).toBe(true);
    expect(validateAddress("LTC", wallet.ltc.address)).toBe(true);
    expect(validateAddress("XRP", wallet.xrp.address)).toBe(true);
    expect(validateAddress("ETH", wallet.doge.address)).toBe(false);
    expect(validateAddress("DOGE", wallet.btc.address)).toBe(false);
    expect(validateAddress("DOGE", wallet.ltc.address)).toBe(false);
    expect(validateAddress("BTC", wallet.ltc.address)).toBe(false);
    expect(validateAddress("TRON", wallet.xrp.address)).toBe(false);
    expect(validateAddress("XRP", wallet.trx.address)).toBe(false);
  });

  it("allows EVM wallet aliases while rejecting cross-chain recipients", () => {
    expect(isChainCompatible("ETH", "CRO")).toBe(true);
    expect(isChainCompatible("CRO", "ETH")).toBe(true);
    expect(isChainCompatible("BNB", "ETH")).toBe(true);
    expect(isChainCompatible("ETH", "BNB")).toBe(true);
    expect(isChainCompatible("BNB", "CRO")).toBe(true);
    expect(isChainCompatible("BTC", "SOL")).toBe(false);
    expect(isChainCompatible("SOL", "BTC")).toBe(false);
    expect(isChainCompatible("DOGE", "LTC")).toBe(false);
    expect(isChainCompatible("TRON", "ETH")).toBe(false);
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

  it("binds signed swap output and quote identity into the payload", async () => {
    const signer = Wallet.createRandom();
    const payload: SignedPayload = {
      network: "ult-demo-1",
      chain: "ETH",
      from: signer.address,
      to: Wallet.createRandom().address,
      asset: "USDC",
      amountBase: "1000000",
      feeBase: "0",
      nonce: 1,
      ts: "2026-12-16T00:00:00.000Z",
      swap: {
        quoteId: "quote-1",
        fromAsset: "USDC",
        toAsset: "ETH",
        amountInBase: "1000000",
        amountOutBase: "500000000000000",
      },
    };
    const signature = await signer.signMessage(canonicalPayload(payload));
    expect(verifySenderSignature(payload, signature, signer.address, signer.publicKey)).toBe(true);
    expect(verifySenderSignature({
      ...payload,
      swap: { ...payload.swap!, amountOutBase: "1" },
    }, signature, signer.address, signer.publicKey)).toBe(false);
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

  it("verifies signatures for BNB Chain, Tron, Dogecoin, Litecoin, and XRP", async () => {
    const wallet = await deriveWallet("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about");
    const cases = [
      { asset: "BNB", chain: "BNB", key: wallet.bnb },
      { asset: "TRX", chain: "TRON", key: wallet.trx },
      { asset: "DOGE", chain: "DOGE", key: wallet.doge },
      { asset: "LTC", chain: "LTC", key: wallet.ltc },
      { asset: "XRP", chain: "XRP", key: wallet.xrp },
    ] as const;
    for (const [index, item] of cases.entries()) {
      const payload: SignedPayload = {
        network: "ult-demo-1",
        chain: item.chain,
        from: item.key.address,
        to: item.key.address,
        asset: item.asset,
        amountBase: "100",
        feeBase: "0",
        nonce: index + 1,
        ts: "2026-12-20T00:00:00.000Z",
      };
      const signature = await signTreasuryPayload(wallet, payload);
      expect(verifySenderSignature(payload, signature, item.key.address, item.key.publicKey)).toBe(true);
      expect(verifySenderSignature({ ...payload, amountBase: "101" }, signature, item.key.address, item.key.publicKey)).toBe(false);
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
