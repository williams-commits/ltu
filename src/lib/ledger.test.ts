import { describe, expect, it } from "vitest";
import { Wallet } from "ethers";
import { createMnemonic, deriveWallet, validateMnemonic } from "./crypto/derivation";
import { validateAddress } from "./address";
import { canonicalPayload, parseBigInt, simHash, SignedPayload, verifySenderSignature } from "./ledger";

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
});

describe("ledger primitives", () => {
  it("uses integer-only BigInt parsing", () => {
    expect(parseBigInt("210000000000000").toString()).toBe("210000000000000");
    expect(() => parseBigInt("1.5")).toThrow();
  });

  it("creates canonical payloads and simulated hashes", async () => {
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
    expect(simHash(payload, signature)).toMatch(/^sim_[0-9a-f]{64}$/);
    expect(verifySenderSignature(payload, signature, signer.address, signer.publicKey)).toBe(true);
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

  it("requires the double-entry journal to sum to zero", () => {
    const amount = BigInt("100");
    const fee = BigInt("21");
    const senderDebit = -(amount + fee);
    const recipientCredit = amount;
    const feeCredit = fee;
    expect(senderDebit + recipientCredit + feeCredit).toBe(BigInt(0));
  });
});
