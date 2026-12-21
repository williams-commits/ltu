import { describe, expect, it } from "vitest";
import { SUPPORTED_ASSETS } from "@/lib/asset-metadata";
import type { Asset } from "@/lib/constants";
import {
  DEFAULT_VISIBLE_ASSETS,
  getOrderedVisibleAssets,
  readVisibleAssets,
} from "./wallet-asset-visibility";

describe("wallet asset visibility", () => {
  it("defaults to ten assets but preserves explicit selections", () => {
    expect(DEFAULT_VISIBLE_ASSETS).toHaveLength(10);
    expect(readVisibleAssets(null)).toEqual([...SUPPORTED_ASSETS.slice(0, 10)]);
    expect(readVisibleAssets([])).toEqual([]);
    expect(readVisibleAssets(["PEPE", "ETH", "invalid", "ETH"])).toEqual(["ETH", "PEPE"]);
  });

  it("auto-includes held assets and sorts the selection by descending USD value", () => {
    const balances = Object.fromEntries(SUPPORTED_ASSETS.map((asset) => [asset, "0"])) as Record<Asset, string>;
    const prices = Object.fromEntries(SUPPORTED_ASSETS.map((asset) => [asset, null])) as Record<Asset, number | null>;
    balances.ETH = "1000000000000000000";
    balances.BTC = "100000000";
    prices.ETH = 3_000;
    prices.BTC = 50_000;

    expect(getOrderedVisibleAssets(["ETH", "USDC"], balances, prices)).toEqual(["BTC", "ETH", "USDC"]);
  });
});
