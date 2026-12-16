import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";
import { EXTERNAL_MARKET_ASSET_CATALOG } from "@/lib/market-catalog";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("external market instrument API", () => {
  it("returns provider-backed stock and commodity quotes and identifies unavailable symbols", async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: URL) => {
      const url = new URL(input.toString());
      if (url.hostname === "api.frankfurter.dev") {
        return new Response(JSON.stringify([
          { base: "KRW", quote: "USD", rate: 0.0007, date: "2026-12-16" },
        ]), { status: 200 });
      }
      const symbol = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
      if (symbol === "MSTR") return new Response("unavailable", { status: 503 });
      return new Response(JSON.stringify({
        chart: {
          result: [{
            meta: {
              currency: symbol === "000660.KS" || symbol === "005930.KS" ? "KRW" : "USD",
              symbol,
              regularMarketPrice: symbol === "SNDK" ? 82.25 : symbol === "000660.KS" ? 1176000 : symbol === "005930.KS" ? 174000 : 123.45,
              regularMarketChangePercent: -1.25,
            },
          }],
        },
      }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET();
    const result = await response.json();

    expect(result.source).toBe("yahoo-finance");
    expect(result.assets).toHaveLength(EXTERNAL_MARKET_ASSET_CATALOG.length);
    expect(result.assets).toEqual(expect.arrayContaining([
      expect.objectContaining({ symbol: "SNDK", priceUsd: 82.25, change24h: -1.25 }),
      expect.objectContaining({ symbol: "DRAM", priceUsd: 123.45, change24h: -1.25 }),
      expect.objectContaining({ symbol: "BRENTOIL", priceUsd: 123.45, change24h: -1.25 }),
      expect.objectContaining({ symbol: "SKHX", name: "SK Hynix", priceUsd: 823.2, change24h: -1.25 }),
      expect.objectContaining({ symbol: "SMSN", name: "Samsung Electronics", priceUsd: 121.8, change24h: -1.25 }),
      expect.objectContaining({ symbol: "MSTR", priceUsd: null, change24h: null }),
    ]));
    expect(result.unavailableSymbols).toContain("MSTR");
    expect(fetchMock).toHaveBeenCalledTimes(EXTERNAL_MARKET_ASSET_CATALOG.length + 2);
  });
});
