import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("FX reference rate API", () => {
  it("derives EUR/USD and GBP/USD from the provider's USD base rates", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify([
      { date: "2026-12-15", base: "USD", quote: "EUR", rate: 0.86 },
      { date: "2026-12-15", base: "USD", quote: "GBP", rate: 0.74 },
      { date: "2026-12-15", base: "USD", quote: "JPY", rate: 155.2 },
    ]), { status: 200 })));

    const response = await GET();
    const result = await response.json();

    expect(result.source).toBe("frankfurter");
    expect(result.pairs).toEqual([
      { base: "EUR", quote: "USD", symbol: "EUR/USD", name: "Euro / US Dollar", rate: 1 / 0.86, date: "2026-12-15" },
      { base: "GBP", quote: "USD", symbol: "GBP/USD", name: "British Pound / US Dollar", rate: 1 / 0.74, date: "2026-12-15" },
      { base: "USD", quote: "JPY", symbol: "USD/JPY", name: "US Dollar / Japanese Yen", rate: 155.2, date: "2026-12-15" },
    ]);
  });
});
