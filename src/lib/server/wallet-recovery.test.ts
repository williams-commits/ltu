import { afterEach, describe, expect, it } from "vitest";
import {
  createRecoveryPassphrase,
  decryptWalletRecovery,
  encryptWalletRecovery,
  hashRecoveryPassphrase,
  verifyRecoveryPassphrase,
} from "./wallet-recovery";

const recoveryPhrase = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

describe("wallet recovery encryption", () => {
  afterEach(() => {
    delete process.env.WALLET_BACKUP_ENCRYPTION_KEY;
  });

  it("round-trips a valid phrase and binds the ciphertext to its wallet", () => {
    process.env.WALLET_BACKUP_ENCRYPTION_KEY = "11".repeat(32);
    const encrypted = encryptWalletRecovery("wallet-1", recoveryPhrase);

    expect(encrypted.ciphertext).not.toContain("abandon");
    expect(decryptWalletRecovery("wallet-1", encrypted)).toBe(recoveryPhrase);
    expect(() => decryptWalletRecovery("wallet-2", encrypted)).toThrow();
  });

  it("rejects a missing or malformed server encryption key", () => {
    expect(() => encryptWalletRecovery("wallet-1", recoveryPhrase)).toThrow(/WALLET_BACKUP_ENCRYPTION_KEY/);
    process.env.WALLET_BACKUP_ENCRYPTION_KEY = "not-a-key";
    expect(() => encryptWalletRecovery("wallet-1", recoveryPhrase)).toThrow(/WALLET_BACKUP_ENCRYPTION_KEY/);
  });
});

describe("admin recovery passphrase", () => {
  it("generates a high-entropy passphrase and verifies only its matching hash", () => {
    const passphrase = createRecoveryPassphrase();
    const hash = hashRecoveryPassphrase(passphrase);

    expect(passphrase).toHaveLength(43);
    expect(hash).not.toContain(passphrase);
    expect(verifyRecoveryPassphrase(passphrase, hash)).toBe(true);
    expect(verifyRecoveryPassphrase(`${passphrase}x`, hash)).toBe(false);
    expect(verifyRecoveryPassphrase(passphrase, "malformed")).toBe(false);
  });
});
