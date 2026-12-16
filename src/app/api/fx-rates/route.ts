import { NextResponse } from "next/server";
import {
  CURRENCY_PAIR_CATALOG,
  emptyCurrencyPairs,
  type CurrencyPairQuote,
} from "@/lib/market-catalog";

type ProviderRate = { rate: number; date: string | null };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readProviderRates(value: unknown): CurrencyPairQuote[] | null {
  if (!Array.isArray(value)) return null;
  const rates = new Map<string, ProviderRate>();
  for (const item of value) {
    if (!isRecord(item) || typeof item.quote !== "string") continue;
    const rate = item.rate;
    if (item.base?.toString().toUpperCase() !== "USD" || typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
      continue;
    }
    rates.set(item.quote.toUpperCase(), {
      rate,
      date: typeof item.date === "string" ? item.date : null,
    });
  }

  const pairs = CURRENCY_PAIR_CATALOG.map((pair) => {
    const providerRate = rates.get(pair.base === "USD" ? pair.quote : pair.base);
    if (!providerRate) return { ...pair, rate: null, date: null };
    return {
      ...pair,
      rate: pair.base === "USD" ? providerRate.rate : 1 / providerRate.rate,
      date: providerRate.date,
    };
  });
  return pairs.some((pair) => pair.rate !== null) ? pairs : null;
}

export async function GET() {
  const url = new URL("https://api.frankfurter.dev/v2/rates");
  url.searchParams.set("base", "USD");
  url.searchParams.set("quotes", "EUR,GBP,JPY");

  try {
    const response = await fetch(url, { next: { revalidate: 3600 } });
    if (!response.ok) throw new Error("Frankfurter unavailable");
    const pairs = readProviderRates(await response.json());
    if (!pairs) throw new Error("Frankfurter returned invalid reference rates");
    return NextResponse.json({ source: "frankfurter", pairs });
  } catch {
    return NextResponse.json({ source: "unavailable", pairs: emptyCurrencyPairs() });
  }
}
