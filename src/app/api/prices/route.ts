import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ASSET_DECIMALS, type Asset } from "@/lib/constants";
import { ASSET_METADATA } from "@/lib/asset-metadata";
import {
  ALL_MARKET_ASSET_CATALOG,
  emptyMarketAssets,
  MARKET_ASSET_CATALOG,
  type MarketAssetQuote,
} from "@/lib/market-catalog";

type PriceMap = Record<Asset, number | null>;
type PriceChanges = Record<Asset, number | null>;

const ASSETS = Object.keys(ASSET_DECIMALS) as Asset[];
const fallback: PriceMap = {
  ETH: 3521, BTC: 96420, SOL: 198, CRO: 0.12, USDC: 1,
  BNB: null, USDT_ETH: null, USDT_SOL: null, USDT_BNB: null,
  TRX: null, USDT_TRON: null, DOGE: null, LTC: null, XRP: null,
  LINK: null, UNI: null, PUMP: null, WLFI: null, PAXG: null,
  XAUT: null, ONDO: null, AAVE: null, MKR: null, COMP: null,
  CRV: null, ONEINCH: null, PEPE: null,
};
const noChanges: PriceChanges = Object.fromEntries(ASSETS.map((asset) => [asset, null])) as PriceChanges;
const logoHosts = new Set(["coin-images.coingecko.com", "assets.coingecko.com"]);

type PriceCacheSnapshot = {
  prices: PriceMap;
  changes24h: PriceChanges;
  hasChanges: boolean;
  marketAssets: MarketAssetQuote[] | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPriceMap(value: unknown): value is PriceMap {
  return isRecord(value) && ASSETS.every((asset) => {
    const price = value[asset];
    return price === null || (typeof price === "number" && Number.isFinite(price) && price > 0);
  });
}

function normalizePrices(value: unknown): PriceMap | null {
  if (!isPriceMap(value)) return null;
  return Object.fromEntries(ASSETS.map((asset) => [asset, value[asset]])) as PriceMap;
}

function normalizeChanges(value: unknown): PriceChanges {
  return Object.fromEntries(ASSETS.map((asset) => {
    if (!isRecord(value)) return [asset, null];
    const change = value[asset];
    return [asset, typeof change === "number" && Number.isFinite(change) ? change : null];
  })) as PriceChanges;
}

function readLogoUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !logoHosts.has(url.hostname) || !url.pathname.startsWith("/coins/images/")) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

function normalizeMarketAssets(value: unknown): MarketAssetQuote[] | null {
  if (!Array.isArray(value)) return null;
  const byId = new Map<string, Record<string, unknown>>();
  for (const item of value) {
    if (isRecord(item) && typeof item.id === "string") byId.set(item.id, item);
  }

  return ALL_MARKET_ASSET_CATALOG.map((definition) => {
    const item = byId.get(definition.id) ??
      (definition.providerId ? byId.get(definition.providerId) : undefined);
    const price = item?.priceUsd;
    const change = item?.change24h;
    return {
      ...definition,
      priceUsd: typeof price === "number" && Number.isFinite(price) && price > 0 ? price : null,
      change24h: typeof change === "number" && Number.isFinite(change) ? change : null,
      logoUrl: readLogoUrl(item?.logoUrl),
    };
  });
}

function readCache(value: unknown): PriceCacheSnapshot | null {
  if (isRecord(value) && isRecord(value.prices)) {
    const prices = normalizePrices(value.prices);
    if (!prices) return null;
    return {
      prices,
      changes24h: normalizeChanges(value.changes24h),
      hasChanges: isRecord(value.changes24h),
      marketAssets: normalizeMarketAssets(value.marketAssets),
    };
  }
  const prices = normalizePrices(value);
  return prices ? { prices, changes24h: noChanges, hasChanges: false, marketAssets: null } : null;
}

function fallbackMarketAssets(prices: PriceMap, changes24h: PriceChanges): MarketAssetQuote[] {
  return emptyMarketAssets().map((asset) => {
    const supportedAsset = asset.walletAssets?.[0] ??
      ASSETS.find((candidate) => ASSET_METADATA[candidate].symbol === asset.symbol);
    return supportedAsset
      ? { ...asset, priceUsd: prices[supportedAsset] ?? null, change24h: changes24h[supportedAsset] }
      : asset;
  });
}

function readPositiveNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function readChange(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readProviderMarketAssets(value: unknown): MarketAssetQuote[] | null {
  if (!Array.isArray(value)) return null;
  const byId = new Map<string, Record<string, unknown>>();
  for (const item of value) {
    if (isRecord(item) && typeof item.id === "string") byId.set(item.id, item);
  }
  if (byId.size === 0) return null;

  return ALL_MARKET_ASSET_CATALOG.map((definition) => {
    const item = byId.get(definition.id) ??
      (definition.providerId ? byId.get(definition.providerId) : undefined);
    return {
      ...definition,
      priceUsd: readPositiveNumber(item?.current_price),
      change24h: readChange(item?.price_change_percentage_24h),
      logoUrl: readLogoUrl(item?.image),
    };
  });
}

function walletPrices(marketAssets: MarketAssetQuote[]): PriceMap {
  return Object.fromEntries(ASSETS.map((asset) => {
    const marketAsset = marketAssets.find((item) => item.walletAssets?.includes(asset)) ??
      marketAssets.find((item) => item.symbol === ASSET_METADATA[asset].symbol);
    return [asset, marketAsset?.priceUsd ?? fallback[asset]];
  })) as PriceMap;
}

function walletChanges(marketAssets: MarketAssetQuote[]): PriceChanges {
  return Object.fromEntries(ASSETS.map((asset) => {
    const marketAsset = marketAssets.find((item) => item.walletAssets?.includes(asset)) ??
      marketAssets.find((item) => item.symbol === ASSET_METADATA[asset].symbol);
    return [asset, marketAsset?.change24h ?? null];
  })) as PriceChanges;
}

function providerUrl(): URL {
  const url = new URL("https://api.coingecko.com/api/v3/coins/markets");
  url.searchParams.set("vs_currency", "usd");
  const providerIds = [...new Set(MARKET_ASSET_CATALOG.map((asset) => asset.providerId ?? asset.id))];
  url.searchParams.set("ids", providerIds.join(","));
  url.searchParams.set("price_change_percentage", "24h");
  url.searchParams.set("sparkline", "false");
  return url;
}

export async function GET() {
  const cached = await prisma.priceCache.findUnique({ where: { id: "coingecko-60s" } });
  const cachedSnapshot = cached ? readCache(cached.prices) : null;
  const cacheIsFresh = cached && cached.updatedAt.getTime() > Date.now() - 60_000;
  if (cacheIsFresh && cachedSnapshot?.hasChanges && cachedSnapshot.marketAssets) {
    return NextResponse.json({
      source: "cache",
      prices: cachedSnapshot.prices,
      changes24h: cachedSnapshot.changes24h,
      marketAssets: cachedSnapshot.marketAssets,
    });
  }

  try {
    const response = await fetch(providerUrl(), { next: { revalidate: 60 } });
    if (!response.ok) throw new Error("CoinGecko unavailable");
    const marketAssets = readProviderMarketAssets(await response.json());
    if (!marketAssets) throw new Error("CoinGecko returned invalid market data");
    const prices = walletPrices(marketAssets);
    const changes24h = walletChanges(marketAssets);
    await prisma.priceCache.upsert({
      where: { id: "coingecko-60s" },
      update: { prices: { prices, changes24h, marketAssets } },
      create: { id: "coingecko-60s", prices: { prices, changes24h, marketAssets } },
    });
    return NextResponse.json({ source: "coingecko", prices, changes24h, marketAssets });
  } catch {
    if (cachedSnapshot) {
      return NextResponse.json({
        source: "stale-cache",
        prices: cachedSnapshot.prices,
        changes24h: cachedSnapshot.changes24h,
        marketAssets: cachedSnapshot.marketAssets ??
          fallbackMarketAssets(cachedSnapshot.prices, cachedSnapshot.changes24h),
      });
    }
    return NextResponse.json({
      source: "static-fallback",
      prices: fallback,
      changes24h: noChanges,
      marketAssets: fallbackMarketAssets(fallback, noChanges),
    });
  }
}
