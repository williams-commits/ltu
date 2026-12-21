import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    priceCache: {
      findUnique: mocks.findUnique,
      upsert: mocks.upsert,
    },
  },
}));

import { GET } from "./route";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("market price API", () => {
  it("uses live CoinGecko prices and keeps USDT quotes network-specific", async () => {
    mocks.findUnique.mockResolvedValue(null);
    mocks.upsert.mockResolvedValue({});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify([
      {
        id: "usd-coin",
        current_price: 0.9998,
        price_change_percentage_24h: -0.02,
        image: "https://coin-images.coingecko.com/coins/images/6319/large/USDC.png",
      },
      {
        id: "tether",
        current_price: 0.9997,
        price_change_percentage_24h: 0.01,
        image: "https://coin-images.coingecko.com/coins/images/325/large/Tether.png",
      },
      {
        id: "binance-bridged-usdt-bnb-smart-chain",
        current_price: 1.001,
        price_change_percentage_24h: 0.02,
        image: "https://coin-images.coingecko.com/coins/images/325/large/Tether.png",
      },
      {
        id: "chainlink",
        current_price: 13.21,
        price_change_percentage_24h: 1.25,
        image: "https://coin-images.coingecko.com/coins/images/877/large/chainlink-new-logo.png",
      },
      {
        id: "pump-fun",
        current_price: 0.004,
        price_change_percentage_24h: -2.5,
        image: "https://coin-images.coingecko.com/coins/images/67185/large/pump.jpg",
      },
    ]), { status: 200 })));

    const response = await GET();
    const result = await response.json();

    expect(result.source).toBe("coingecko");
    expect(result.prices.USDC).toBe(0.9998);
    expect(result.changes24h.USDC).toBe(-0.02);
    expect(result.prices.USDT_ETH).toBe(0.9997);
    expect(result.prices.USDT_SOL).toBe(0.9997);
    expect(result.prices.USDT_TRON).toBe(0.9997);
    expect(result.prices.USDT_BNB).toBe(1.001);
    expect(result.prices.LINK).toBe(13.21);
    expect(result.prices.PUMP).toBe(0.004);
    expect(result.marketAssets).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "chainlink", walletAssets: ["LINK"], walletSupported: true }),
      expect.objectContaining({ id: "pump-fun", walletAssets: ["PUMP"], walletSupported: true }),
    ]));
    expect(result.marketAssets.filter((asset: { providerId?: string }) => asset.providerId === "tether")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "tether-ethereum", walletAssets: ["USDT_ETH"], priceUsd: 0.9997 }),
        expect.objectContaining({ id: "tether-solana", walletAssets: ["USDT_SOL"], priceUsd: 0.9997 }),
        expect.objectContaining({ id: "tether-tron", walletAssets: ["USDT_TRON"], priceUsd: 0.9997 }),
      ]),
    );
    expect(result.marketAssets.find((asset: { symbol: string }) => asset.symbol === "USDC")).toEqual(expect.objectContaining({
      priceUsd: 0.9998,
      change24h: -0.02,
      logoUrl: "https://coin-images.coingecko.com/coins/images/6319/large/USDC.png",
    }));
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
      update: {
        prices: expect.objectContaining({
          prices: expect.objectContaining({ USDC: 0.9998 }),
          changes24h: expect.objectContaining({ USDC: -0.02 }),
          marketAssets: expect.arrayContaining([expect.objectContaining({
            symbol: "USDC",
            priceUsd: 0.9998,
            change24h: -0.02,
          })]),
        }),
      },
    }));
  });
});
