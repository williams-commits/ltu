import { describe, expect, it } from "vitest";
import {
  balanceFromEntries,
  calculateSwapFeeBase,
  calculateSwapOutputBase,
  maximumSwapInputBase,
  readFreshSwapPrices,
  SWAP_FEE_BPS,
  SWAP_MARKET_MAX_AGE_MS,
} from "./swap-engine";

describe("internal swap arithmetic", () => {
  it("calculates a rounded-up input fee and the largest fee-inclusive input", () => {
    expect(SWAP_FEE_BPS).toBe(30);
    expect(calculateSwapFeeBase("1000000")).toBe("3000");
    expect(calculateSwapFeeBase("2")).toBe("1");
    expect(() => calculateSwapFeeBase("1")).toThrow(/too small/i);
    expect(maximumSwapInputBase("1000000")).toBe("997008");
    expect(maximumSwapInputBase("2")).toBe("0");
    expect(maximumSwapInputBase("3")).toBe("2");
    expect(BigInt(maximumSwapInputBase("1000000")) +
      BigInt(calculateSwapFeeBase(maximumSwapInputBase("1000000")))).toBe(1000000n);
  });

  it("converts between assets with different decimal scales using integer arithmetic", () => {
    expect(calculateSwapOutputBase({
      amountInBase: "1000000",
      fromAsset: "USDC",
      toAsset: "ETH",
      fromPriceUsd: "1",
      toPriceUsd: "2000",
    })).toBe("500000000000000");
  });

  it("uses the exact network-specific market listing for same-symbol tokens", () => {
    const snapshot = {
      marketAssets: [
        { symbol: "USDT", walletAssets: ["USDT_ETH"], priceUsd: 1 },
        { symbol: "USDT", walletAssets: ["USDT_SOL"], priceUsd: 0.99 },
      ],
    };

    expect(readFreshSwapPrices(
      snapshot,
      "USDT_SOL",
      "USDT_ETH",
      new Date(10_000),
      10_000,
    )).toEqual({ fromPriceUsd: "0.99", toPriceUsd: "1" });
  });

  it("rejects stale provider prices and invalid amounts or prices", () => {
    const prices = { marketAssets: [{ symbol: "ETH", priceUsd: 2000 }, { symbol: "USDC", priceUsd: 1 }] };
    expect(readFreshSwapPrices(
      prices,
      "ETH",
      "USDC",
      new Date(1),
      1 + SWAP_MARKET_MAX_AGE_MS + 1,
    )).toBeNull();
    expect(() => calculateSwapOutputBase({
      amountInBase: "0",
      fromAsset: "ETH",
      toAsset: "USDC",
      fromPriceUsd: "2000",
      toPriceUsd: "1",
    })).toThrow(/positive/);
    expect(() => calculateSwapOutputBase({
      amountInBase: "1",
      fromAsset: "ETH",
      toAsset: "USDC",
      fromPriceUsd: "2000",
      toPriceUsd: "0",
    })).toThrow(/invalid|unavailable/i);
  });

  it("sums journal amounts without converting base units through floating point", () => {
    expect(balanceFromEntries([{ amountBase: "9007199254740993" }, { amountBase: "-3" }]))
      .toBe(9007199254740990n);
  });
});
