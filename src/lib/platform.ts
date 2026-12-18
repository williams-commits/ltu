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

// Add for support later

export function getFaucetMnemonic(): string {
  const entropy = createHmac("sha256", getAdminMnemonic())
    .update("ult-demo-1:faucet-treasury:v1")
    .digest()
    .subarray(0, 16);
  return bip39.entropyToMnemonic(entropy);
}
