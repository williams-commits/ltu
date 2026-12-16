import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const ASSETS = ["BTC", "ETH", "USDC", "CRO", "SOL"] as const;
type Asset = (typeof ASSETS)[number];
type PriceMap = Record<Asset, number>;
type PriceChanges = Record<Asset, number | null>;

const fallback: PriceMap = { ETH: 3521, BTC: 96420, SOL: 198, CRO: 0.12, USDC: 1 };
const noChanges: PriceChanges = { BTC: null, ETH: null, USDC: null, CRO: null, SOL: null };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPriceMap(value: unknown): value is PriceMap {
  return isRecord(value) && ASSETS.every((asset) => {
    const price = value[asset];
    return typeof price === "number" && Number.isFinite(price) && price > 0;
  });
}

function normalizePrices(value: unknown): PriceMap | null {
  if (!isPriceMap(value)) return null;
  return { BTC: value.BTC, ETH: value.ETH, USDC: value.USDC, CRO: value.CRO, SOL: value.SOL };
}

function normalizeChanges(value: unknown): PriceChanges {
  const changeFor = (asset: Asset) => {
    if (!isRecord(value)) return null;
    const change = value[asset];
    return typeof change === "number" && Number.isFinite(change) ? change : null;
  };
  return {
    BTC: changeFor("BTC"),
    ETH: changeFor("ETH"),
    USDC: changeFor("USDC"),
    CRO: changeFor("CRO"),
    SOL: changeFor("SOL"),
  };
}

function readCache(value: unknown) {
  if (isRecord(value) && isRecord(value.prices)) {
    const prices = normalizePrices(value.prices);
    if (!prices) return null;
    return {
      prices,
      changes24h: normalizeChanges(value.changes24h),
      hasChanges: isRecord(value.changes24h),
    };
  }
  const prices = normalizePrices(value);
  return prices ? { prices, changes24h: noChanges, hasChanges: false } : null;
}

function readCoinPrice(coin: unknown, fallbackPrice: number) {
  if (!isRecord(coin)) return fallbackPrice;
  const price = coin.usd;
  return typeof price === "number" && Number.isFinite(price) && price > 0 ? price : fallbackPrice;
}

function readCoinChange(coin: unknown) {
  if (!isRecord(coin)) return null;
  const change = coin.usd_24h_change;
  return typeof change === "number" && Number.isFinite(change) ? change : null;
}

export async function GET() {
  const cached = await prisma.priceCache.findUnique({ where: { id: "coingecko-60s" } });
  const cachedSnapshot = cached ? readCache(cached.prices) : null;
  const cacheIsFresh = cached && cached.updatedAt.getTime() > Date.now() - 60_000;
  if (cacheIsFresh && cachedSnapshot?.hasChanges) {
    return NextResponse.json({
      source: "cache",
      prices: cachedSnapshot.prices,
      changes24h: cachedSnapshot.changes24h,
    });
  }

  try {
    const response = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=ethereum,bitcoin,solana,cronos,usd-coin&vs_currencies=usd&include_24hr_change=true", {
      next: { revalidate: 60 },
    });
    if (!response.ok) throw new Error("CoinGecko unavailable");
    const data: unknown = await response.json();
    if (!isRecord(data)) throw new Error("CoinGecko returned invalid market data");
    const prices = {
      ETH: readCoinPrice(data.ethereum, fallback.ETH),
      BTC: readCoinPrice(data.bitcoin, fallback.BTC),
      SOL: readCoinPrice(data.solana, fallback.SOL),
      CRO: readCoinPrice(data.cronos, fallback.CRO),
      USDC: readCoinPrice(data["usd-coin"], fallback.USDC),
    };
    const changes24h = {
      ETH: readCoinChange(data.ethereum),
      BTC: readCoinChange(data.bitcoin),
      SOL: readCoinChange(data.solana),
      CRO: readCoinChange(data.cronos),
      USDC: readCoinChange(data["usd-coin"]),
    };
    await prisma.priceCache.upsert({
      where: { id: "coingecko-60s" },
      update: { prices: { prices, changes24h } },
      create: { id: "coingecko-60s", prices: { prices, changes24h } },
    });
    return NextResponse.json({ source: "coingecko", prices, changes24h });
  } catch {
    if (cachedSnapshot) {
      return NextResponse.json({
        source: "stale-cache",
        prices: cachedSnapshot.prices,
        changes24h: cachedSnapshot.changes24h,
      });
    }
    return NextResponse.json({ source: "static-fallback", prices: fallback, changes24h: noChanges });
  }
}
