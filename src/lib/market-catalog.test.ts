import { describe, expect, it } from "vitest";
import { MARKET_ASSET_CATALOG } from "./market-catalog";
import { ASSET_METADATA, SUPPORTED_ASSETS } from "./asset-metadata";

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
      ["binance-bridged-usdt-bnb-smart-chain", ["USDT_BNB"]],
    ]);
    expect(
      MARKET_ASSET_CATALOG.find((asset) => asset.id === "binance-bridged-usdt-bnb-smart-chain")
        ?.walletAssets,
    ).toEqual(["USDT_BNB"]);
  });

  it("wires every remaining supported token to its distinct ledger asset and canonical network", () => {
    const expected = {
      LINK: ["LINK", "ETH", "ERC-20"],
      UNI: ["UNI", "ETH", "ERC-20"],
      PUMP: ["PUMP", "SOL", "SPL"],
      WLFI: ["WLFI", "ETH", "ERC-20"],
      PAXG: ["PAXG", "ETH", "ERC-20"],
      XAUT: ["XAUT", "ETH", "ERC-20"],
      ONDO: ["ONDO", "ETH", "ERC-20"],
      AAVE: ["AAVE", "ETH", "ERC-20"],
      MKR: ["MKR", "ETH", "ERC-20"],
      COMP: ["COMP", "ETH", "ERC-20"],
      CRV: ["CRV", "ETH", "ERC-20"],
      ONEINCH: ["1INCH", "ETH", "ERC-20"],
      PEPE: ["PEPE", "ETH", "ERC-20"],
    } as const;

    for (const [asset, [symbol, chain, standard]] of Object.entries(expected)) {
      const listing = MARKET_ASSET_CATALOG.find((item) => item.symbol === symbol);
      expect(listing, `${symbol} market entry`).toMatchObject({
        walletSupported: true,
        walletAssets: [asset],
      });
      expect(ASSET_METADATA[asset as keyof typeof ASSET_METADATA]).toMatchObject({
        chain,
        kind: "token",
        symbol,
        standard,
      });
      const metadata = ASSET_METADATA[asset as keyof typeof ASSET_METADATA];
      if (metadata.kind !== "token") throw new Error(`${symbol} must be token metadata`);
      expect(metadata.contractAddress).toMatch(/^(?:0x[0-9a-f]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/i);
    }
  });

  it("includes each wallet-supported asset exactly once in wallet action pickers", () => {
    for (const asset of SUPPORTED_ASSETS) {
      const metadata = ASSET_METADATA[asset];
      const matches = MARKET_ASSET_CATALOG.filter((listing) =>
        listing.walletSupported &&
        (listing.walletAssets
          ? listing.walletAssets.includes(asset)
          : listing.symbol === metadata.symbol),
      );
      expect(matches, `${asset} picker entry`).toHaveLength(1);
    }
  });
});
