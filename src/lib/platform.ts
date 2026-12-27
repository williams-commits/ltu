import { createHmac } from "node:crypto";
import * as bip39 from "bip39";

export function getAdminMnemonic(): string {
  if (process.env.ADMIN_MNEMONIC?.trim()) return process.env.ADMIN_MNEMONIC.trim();
  if (process.env.TREASURY_PASSPHRASE?.trim()) {
    const words = process.env.TREASURY_PASSPHRASE.trim().split(/\s+/).filter(Boolean);
    if (words.length >= 12) return words.slice(0, 12).join(" ").toLowerCase();
  }
  return "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
}

export function getSupportMnemonic(): string {
  if (process.env.SUPPORT_MNEMONIC?.trim()) return process.env.SUPPORT_MNEMONIC.trim();
  const entropy = createHmac("sha256", getAdminMnemonic())
    .update("ult-demo-1:support-access:v1")
    .digest()
    .subarray(0, 16);
  return bip39.entropyToMnemonic(entropy);
}

export function getUserMnemonic(): string | null {
  const mnemonic = process.env.USER_MNEMONIC?.trim();
  return mnemonic ? mnemonic : null;
}

export function getFaucetMnemonic(): string {
  const entropy = createHmac("sha256", getAdminMnemonic())
    .update("ult-demo-1:faucet-treasury:v1")
    .digest()
    .subarray(0, 16);
  return bip39.entropyToMnemonic(entropy);
}
