import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { validateMnemonic } from "@/lib/crypto/derivation";

const RECOVERY_AAD_PREFIX = "ult-wallet-recovery:v1:";

export type EncryptedWalletRecovery = {
  ciphertext: string;
  iv: string;
  authTag: string;
};

function getEncryptionKey(): Buffer {
  const key = process.env.WALLET_BACKUP_ENCRYPTION_KEY?.trim();
  if (!key || !/^[\da-fA-F]{64}$/.test(key)) {
    throw new Error("WALLET_BACKUP_ENCRYPTION_KEY must be configured as 32 random bytes in hex.");
  }
  return Buffer.from(key, "hex");
}

export function assertWalletRecoveryConfigured(): void {
  getEncryptionKey();
}

export function encryptWalletRecovery(walletId: string, mnemonic: string): EncryptedWalletRecovery {
  const normalized = mnemonic.trim().toLowerCase().split(/\s+/).filter(Boolean).join(" ");
  if (!validateMnemonic(normalized)) throw new Error("Cannot back up an invalid recovery phrase.");

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  cipher.setAAD(Buffer.from(`${RECOVERY_AAD_PREFIX}${walletId}`, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(normalized, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptWalletRecovery(
  walletId: string,
  backup: EncryptedWalletRecovery,
): string {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(backup.iv, "base64"),
  );
  decipher.setAAD(Buffer.from(`${RECOVERY_AAD_PREFIX}${walletId}`, "utf8"));
  decipher.setAuthTag(Buffer.from(backup.authTag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(backup.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
  if (!validateMnemonic(plaintext)) throw new Error("Decrypted wallet recovery data is invalid.");
  return plaintext;
}

export function createRecoveryPassphrase(): string {
  return randomBytes(32).toString("base64url");
}

export function hashRecoveryPassphrase(passphrase: string): string {
  const salt = randomBytes(16);
  const digest = createHash("sha256").update(salt).update(passphrase, "utf8").digest();
  return `${salt.toString("hex")}.${digest.toString("hex")}`;
}

export function verifyRecoveryPassphrase(passphrase: string, storedHash: string): boolean {
  const [saltHex, digestHex, ...extra] = storedHash.split(".");
  if (
    extra.length > 0 ||
    !saltHex ||
    !digestHex ||
    !/^[\da-f]{32}$/i.test(saltHex) ||
    !/^[\da-f]{64}$/i.test(digestHex)
  ) {
    return false;
  }
  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(digestHex, "hex");
  const actual = createHash("sha256").update(salt).update(passphrase, "utf8").digest();
  return timingSafeEqual(actual, expected);
}
