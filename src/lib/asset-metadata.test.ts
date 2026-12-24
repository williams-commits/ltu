import { describe, expect, it } from "vitest";
import { getAssetDisplayName, getAssetDisplaySymbol } from "@/lib/asset-metadata";
import { formatAssetAmount } from "@/lib/format-asset-amount";

describe("asset display symbols", () => {
  it.each([
    ["USDT_ETH", "USDT-ETH"],
    ["USDT_SOL", "USDT-SOL"],
    ["USDT_BNB", "USDT-BNB"],
    ["USDT_TRON", "USDT-TRON"],
  ])("distinguishes %s in the UI", (asset, expected) => {
    expect(getAssetDisplaySymbol(asset)).toBe(expected);
  });

  it("keeps other asset symbols and unknown values unchanged", () => {
    expect(getAssetDisplaySymbol("BTC")).toBe("BTC");
    expect(getAssetDisplaySymbol("UNKNOWN")).toBe("UNKNOWN");
  });

  it("uses the readable asset name unless a network-specific label is needed", () => {
    expect(getAssetDisplayName("BTC")).toBe("Bitcoin");
    expect(getAssetDisplayName("USDT_ETH")).toBe("USDT-ETH");
  });

  it("uses the network-specific symbol in formatted amounts", () => {
    expect(formatAssetAmount("1000000", "USDT_ETH")).toBe("1 USDT-ETH");
  });
});
