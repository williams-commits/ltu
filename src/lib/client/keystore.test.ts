import { describe, expect, it } from "vitest";
import { decryptKeystore, encryptKeystore, getNextLocalWalletName } from "./keystore";

describe("encrypted local keystore", () => {
  it("supports passcode verification and re-encryption without changing wallet secrets", async () => {
    const secret = { mnemonic: "twelve secret words remain on this device" };
    const encrypted = await encryptKeystore("123456", secret);

    await expect(decryptKeystore("000000", encrypted)).rejects.toThrow();
    const plaintext = await decryptKeystore("123456", encrypted);
    const updated = await encryptKeystore("654321", plaintext);

    expect(await decryptKeystore("654321", updated)).toEqual(secret);
    await expect(decryptKeystore("123456", updated)).rejects.toThrow();
  }, 15_000);

  it("numbers new local wallets after the highest existing main-wallet number", () => {
    expect(getNextLocalWalletName([])).toBe("ULT-Main-1");
    expect(getNextLocalWalletName([
      { name: "ULT-Main-1" },
      { name: "Custom wallet" },
      { name: "ULT-Main-3" },
    ])).toBe("ULT-Main-4");
  });
});
