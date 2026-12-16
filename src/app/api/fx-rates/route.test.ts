import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";
import { CURRENCY_PAIR_CATALOG } from "@/lib/market-catalog";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("FX reference rate API", () => {
  it("returns expanded USD and cross pairs from the provider's USD base rates", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([
      { date: "2026-12-15", base: "USD", quote: "EUR", rate: 0.86 },
      { date: "2026-12-15", base: "USD", quote: "GBP", rate: 0.74 },
      { date: "2026-12-15", base: "USD", quote: "JPY", rate: 155.2 },
      { date: "2026-12-15", base: "USD", quote: "AUD", rate: 1.5 },
    ]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET();
    const result = await response.json();

    expect(result.source).toBe("frankfurter");
    expect(result.pairs).toHaveLength(CURRENCY_PAIR_CATALOG.length);
    expect(result.pairs).toEqual(expect.arrayContaining([
      { base: "EUR", quote: "USD", symbol: "EUR/USD", name: "Euro / US Dollar", rate: 1 / 0.86, date: "2026-12-15" },
      { base: "GBP", quote: "USD", symbol: "GBP/USD", name: "British Pound / US Dollar", rate: 1 / 0.74, date: "2026-12-15" },
      { base: "USD", quote: "JPY", symbol: "USD/JPY", name: "US Dollar / Japanese Yen", rate: 155.2, date: "2026-12-15" },
      { base: "EUR", quote: "GBP", symbol: "EUR/GBP", name: "Euro / British Pound", rate: 0.74 / 0.86, date: "2026-12-15" },
      { base: "AUD", quote: "JPY", symbol: "AUD/JPY", name: "Australian Dollar / Japanese Yen", rate: 155.2 / 1.5, date: "2026-12-15" },
      { base: "USD", quote: "CAD", symbol: "USD/CAD", name: "US Dollar / Canadian Dollar", rate: null, date: null },
    ]));
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
