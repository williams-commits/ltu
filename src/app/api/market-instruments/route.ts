import { NextResponse } from "next/server";
import {
  emptyExternalMarketAssets,
  EXTERNAL_MARKET_ASSET_CATALOG,
  type MarketAssetQuote,
} from "@/lib/market-catalog";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type YahooQuote = { price: number; change24h: number | null; currency: string };

function readYahooQuote(value: unknown, index: number): YahooQuote | null {
  const definition = EXTERNAL_MARKET_ASSET_CATALOG[index];
  if (!definition || !isRecord(value) || !isRecord(value.chart) || !Array.isArray(value.chart.result)) return null;
  const result = value.chart.result[0];
  if (!isRecord(result) || !isRecord(result.meta)) return null;

  const price = result.meta.regularMarketPrice;
  const change = result.meta.regularMarketChangePercent;
  const currency = result.meta.currency;
  if (currency !== (definition.quoteCurrency ?? "USD")) return null;
  return {
    price: typeof price === "number" && Number.isFinite(price) && price > 0 ? price : 0,
    change24h: typeof change === "number" && Number.isFinite(change) ? change : null,
    currency,
  };
}

async function fetchUsdRate(currency: string): Promise<number> {
  const url = new URL("https://api.frankfurter.dev/v2/rates");
  url.searchParams.set("base", currency);
  url.searchParams.set("quotes", "USD");
  const response = await fetch(url, { next: { revalidate: 3600 } });
  if (!response.ok) throw new Error(`FX conversion unavailable for ${currency}`);

  const rates: unknown = await response.json();
  if (!Array.isArray(rates)) throw new Error(`FX conversion returned invalid data for ${currency}`);
  const entry = rates.find((item) => isRecord(item) && item.base === currency && item.quote === "USD");
  if (!isRecord(entry) || typeof entry.rate !== "number" || !Number.isFinite(entry.rate) || entry.rate <= 0) {
    throw new Error(`FX conversion returned no USD rate for ${currency}`);
  }
  return entry.rate;
}

async function fetchYahooQuote(index: number): Promise<MarketAssetQuote> {
  const definition = EXTERNAL_MARKET_ASSET_CATALOG[index];
  if (!definition?.providerSymbol) throw new Error("Market instrument is missing its provider symbol");

  const url = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(definition.providerSymbol)}`);
  url.searchParams.set("range", "5d");
  url.searchParams.set("interval", "1d");
  const response = await fetch(url, { next: { revalidate: 60 } });
  if (!response.ok) throw new Error(`Yahoo Finance quote unavailable for ${definition.symbol}`);

  const quote = readYahooQuote(await response.json(), index);
  if (!quote?.price) throw new Error(`Yahoo Finance returned no quote for ${definition.symbol}`);
  const usdRate = quote.currency === "USD" ? 1 : await fetchUsdRate(quote.currency);
  return {
    ...definition,
    priceUsd: quote.price * usdRate,
    change24h: quote.change24h,
    logoUrl: null,
  };
}

export async function GET() {
  const results = await Promise.allSettled(
    EXTERNAL_MARKET_ASSET_CATALOG.map((_, index) => fetchYahooQuote(index)),
  );
  const fallbackAssets = emptyExternalMarketAssets();
  const assets = results.map((result, index) =>
    result.status === "fulfilled" ? result.value : fallbackAssets[index],
  );
  const unavailableSymbols = results.flatMap((result, index) =>
    result.status === "rejected" ? [EXTERNAL_MARKET_ASSET_CATALOG[index].symbol] : [],
  );

  return NextResponse.json({
    source: "yahoo-finance",
    assets,
    unavailableSymbols,
  });
}
