import { describe, expect, it } from "vitest";
import { MARKET_ASSET_CATALOG } from "./market-catalog";

describe("network-specific market assets", () => {
  it("keeps each USDT quote tied to the correct wallet asset variant", () => {
    expect(
      MARKET_ASSET_CATALOG.filter((asset) => asset.providerId === "tether").map((asset) => [
        asset.id,
        asset.walletAssets,
      ]),
    ).toEqual([
      ["tether-ethereum", ["USDT_ETH"]],
      ["tether-solana", ["USDT_SOL"]],
      ["tether-tron", ["USDT_TRON"]],
    ]);
    expect(
      MARKET_ASSET_CATALOG.find((asset) => asset.id === "binance-bridged-usdt-bnb-smart-chain")
        ?.walletAssets,
    ).toEqual(["USDT_BNB"]);
  });
});
