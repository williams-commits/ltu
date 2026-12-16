import { describe, expect, it } from "vitest";
import { decryptKeystore, encryptKeystore } from "./keystore";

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
});
