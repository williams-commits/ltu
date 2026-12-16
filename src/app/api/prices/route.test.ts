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
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ethereum: { usd: 3521, usd_24h_change: 1.2 },
      bitcoin: { usd: 96420, usd_24h_change: 0.8 },
      solana: { usd: 198, usd_24h_change: 2.4 },
      cronos: { usd: 0.12, usd_24h_change: null },
      "usd-coin": { usd: 0.9998, usd_24h_change: -0.02 },
    }), { status: 200 })));

    const response = await GET();
    const result = await response.json();

    expect(result.source).toBe("coingecko");
    expect(result.prices.USDC).toBe(0.9998);
    expect(result.changes24h.USDC).toBe(-0.02);
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
      update: {
        prices: {
          prices: expect.objectContaining({ USDC: 0.9998 }),
          changes24h: expect.objectContaining({ USDC: -0.02 }),
        },
      },
    }));
  });
});
