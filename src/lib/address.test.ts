import { describe, expect, it } from "vitest";
import { compatibleWalletChains, isChainCompatible } from "@/lib/address";

describe("compatibleWalletChains", () => {
  it("uses the shared EVM wallet row for ETH and CRO", () => {
    expect(compatibleWalletChains("ETH")).toEqual(["ETH", "CRO"]);
    expect(compatibleWalletChains("CRO")).toEqual(["ETH", "CRO"]);
    expect(isChainCompatible("ETH", "CRO")).toBe(true);
    expect(isChainCompatible("CRO", "ETH")).toBe(true);
  });

  it.each(["BTC", "SOL"] as const)("keeps %s wallet rows chain-specific", (chain) => {
    expect(compatibleWalletChains(chain)).toEqual([chain]);
  });
});
