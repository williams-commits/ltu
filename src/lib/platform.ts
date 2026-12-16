export function getAdminMnemonic(): string {
  if (process.env.ADMIN_MNEMONIC?.trim()) return process.env.ADMIN_MNEMONIC.trim();
  if (process.env.TREASURY_PASSPHRASE?.trim()) {
    const words = process.env.TREASURY_PASSPHRASE.trim().split(/\s+/).filter(Boolean);
    if (words.length >= 12) return words.slice(0, 12).join(" ").toLowerCase();
  }
  return "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
}
