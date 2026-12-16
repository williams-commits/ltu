import { NextResponse } from "next/server";
import {
  CURRENCY_PAIR_CATALOG,
  emptyCurrencyPairs,
  type CurrencyPairQuote,
} from "@/lib/market-catalog";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readProviderRates(value: unknown): CurrencyPairQuote[] | null {
  if (!Array.isArray(value)) return null;
  const ratesByDate = new Map<string, Map<string, number>>();
  for (const item of value) {
    if (!isRecord(item) || typeof item.quote !== "string" || typeof item.date !== "string") continue;
    const rate = item.rate;
    if (item.base?.toString().toUpperCase() !== "USD" || typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
      continue;
    }
    const dailyRates = ratesByDate.get(item.date) ?? new Map<string, number>();
    dailyRates.set(item.quote.toUpperCase(), rate);
    ratesByDate.set(item.date, dailyRates);
  }
  const dates = [...ratesByDate.keys()].sort();
  const currentDate = dates.at(-1);
  const previousDate = dates.at(-2);
  const currentRates = currentDate ? ratesByDate.get(currentDate) : undefined;
  const previousRates = previousDate ? ratesByDate.get(previousDate) : undefined;
  if (!currentDate || !currentRates) return null;

  const pairs = CURRENCY_PAIR_CATALOG.map((pair) => {
    const currentBaseRate = pair.base === "USD" ? 1 : currentRates.get(pair.base);
    const currentQuoteRate = pair.quote === "USD" ? 1 : currentRates.get(pair.quote);
    if (!currentBaseRate || !currentQuoteRate) {
      return { ...pair, rate: null, changePct: null, date: currentDate };
    }
    const rate = currentQuoteRate / currentBaseRate;
    const previousBaseRate = pair.base === "USD" ? 1 : previousRates?.get(pair.base);
    const previousQuoteRate = pair.quote === "USD" ? 1 : previousRates?.get(pair.quote);
    const previousRate = previousBaseRate && previousQuoteRate
      ? previousQuoteRate / previousBaseRate
      : null;
    return {
      ...pair,
      rate,
      changePct: previousRate ? ((rate - previousRate) / previousRate) * 100 : null,
      date: currentDate,
    };
  });
  return pairs.some((pair) => pair.rate !== null) ? pairs : null;
}

export async function GET() {
  const url = new URL("https://api.frankfurter.dev/v2/rates");
  url.searchParams.set("base", "USD");
  const today = new Date();
  url.searchParams.set("to", today.toISOString().slice(0, 10));
  url.searchParams.set("from", new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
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
