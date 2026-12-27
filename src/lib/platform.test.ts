import { afterEach, describe, expect, it } from "vitest";
import { getUserMnemonic } from "./platform";

const originalUserMnemonic = process.env.USER_MNEMONIC;

afterEach(() => {
  if (originalUserMnemonic === undefined) {
    delete process.env.USER_MNEMONIC;
  } else {
    process.env.USER_MNEMONIC = originalUserMnemonic;
  }
});

describe("getUserMnemonic", () => {
  it("returns the configured seed phrase with surrounding whitespace trimmed", () => {
    process.env.USER_MNEMONIC = "  configured user phrase  ";
    expect(getUserMnemonic()).toBe("configured user phrase");
  });

  it("returns null when no user seed phrase is configured", () => {
    delete process.env.USER_MNEMONIC;
    expect(getUserMnemonic()).toBeNull();
  });
});
