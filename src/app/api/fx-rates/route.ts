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
  rates.set("USD", { rate: 1, date: null });

  const pairs = CURRENCY_PAIR_CATALOG.map((pair) => {
    const baseRate = rates.get(pair.base);
    const quoteRate = rates.get(pair.quote);
    if (!baseRate || !quoteRate) return { ...pair, rate: null, date: null };
    return {
      ...pair,
      rate: quoteRate.rate / baseRate.rate,
      date: quoteRate.date ?? baseRate.date,
    };
  });
  return pairs.some((pair) => pair.rate !== null) ? pairs : null;
}

export async function GET() {
  const url = new URL("https://api.frankfurter.dev/v2/rates");
  url.searchParams.set("base", "USD");
  const quoteCurrencies = [...new Set(
    CURRENCY_PAIR_CATALOG.flatMap(({ base, quote }) => [base, quote]).filter((currency) => currency !== "USD"),
  )];
  url.searchParams.set("quotes", quoteCurrencies.join(","));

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
