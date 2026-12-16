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
  it("uses CoinGecko's live USDC spot price and 24-hour change", async () => {
    mocks.findUnique.mockResolvedValue(null);
    mocks.upsert.mockResolvedValue({});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify([
      {
        id: "usd-coin",
        current_price: 0.9998,
        price_change_percentage_24h: -0.02,
        image: "https://coin-images.coingecko.com/coins/images/6319/large/USDC.png",
      },
    ]), { status: 200 })));

    const response = await GET();
    const result = await response.json();

    expect(result.source).toBe("coingecko");
    expect(result.prices.USDC).toBe(0.9998);
    expect(result.changes24h.USDC).toBe(-0.02);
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
