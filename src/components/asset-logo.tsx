"use client";

import Image from "next/image";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { MarketAssetQuote } from "@/lib/market-catalog";
import type { Asset } from "@/lib/constants";
import { appPath } from "@/lib/app-path";

const AssetLogoUrls = createContext<ReadonlyMap<string, string>>(new Map());
const BuiltInAssetLogoUrls: Record<string, string> = {
  BTC: "https://cryptologos.cc/logos/bitcoin-btc-logo.png?v=035",
  ETH: "https://cryptologos.cc/logos/ethereum-eth-logo.png?v=035",
  USDC: "https://cryptologos.cc/logos/usd-coin-usdc-logo.png?v=035",
  SOL: "https://cryptologos.cc/logos/solana-sol-logo.png?v=035",
  CRO: "https://cryptologos.cc/logos/cronos-cro-logo.png?v=035",
  BNB: "https://cryptologos.cc/logos/bnb-bnb-logo.png?v=035",
  USDT: "https://cryptologos.cc/logos/tether-usdt-logo.png?v=035",
  TRX: "https://cryptologos.cc/logos/tron-trx-logo.png?v=035",
  DOGE: "https://cryptologos.cc/logos/dogecoin-doge-logo.png?v=035",
  LTC: "https://cryptologos.cc/logos/litecoin-ltc-logo.png?v=035",
  XRP: "https://cryptologos.cc/logos/xrp-xrp-logo.png?v=035",
  SNDK: "https://www.google.com/s2/favicons?domain=sandisk.com&sz=128",
  NVDA: "https://www.google.com/s2/favicons?domain=nvidia.com&sz=128",
  DRAM: "https://www.google.com/s2/favicons?domain=roundhillinvestments.com&sz=128",
  SKHX: "https://www.google.com/s2/favicons?domain=skhynix.com&sz=128",
  SMSN: "https://www.google.com/s2/favicons?domain=samsung.com&sz=128",
  MSTR: "https://www.google.com/s2/favicons?domain=strategy.com&sz=128",
  AMZN: "https://www.google.com/s2/favicons?domain=amazon.com&sz=128",
  MSFT: "https://www.google.com/s2/favicons?domain=microsoft.com&sz=128",
  INTC: "https://www.google.com/s2/favicons?domain=intel.com&sz=128",
  AMD: "https://www.google.com/s2/favicons?domain=amd.com&sz=128",
  COIN: "https://www.google.com/s2/favicons?domain=coinbase.com&sz=128",
  AAPL: "https://www.google.com/s2/favicons?domain=apple.com&sz=128",
  GOOGL: "https://www.google.com/s2/favicons?domain=abc.xyz&sz=128",
  TSLA: "https://www.google.com/s2/favicons?domain=tesla.com&sz=128",
  SP500: "https://www.google.com/s2/favicons?domain=spglobal.com&sz=128",
  PLATINUM: "/commodity-platinum.svg",
  NATGAS: "/commodity-natural-gas.svg",
  BRENTOIL: "/commodity-oil.svg",
  WTIOIL: "/commodity-oil.svg",
  COPPER: "/commodity-copper.svg",
  GOLD: "/commodity-gold.svg",
  PALLADIUM: "/commodity-palladium.svg",
  SILVER: "/commodity-silver.svg",
};
const NetworkLogoSymbols: Partial<Record<Asset, string>> = {
  USDT_ETH: "ETH",
  USDT_SOL: "SOL",
  USDT_BNB: "BNB",
  USDT_TRON: "TRX",
};

export function AssetLogoProvider({
  assets,
  children,
}: {
  assets?: readonly MarketAssetQuote[];
  children: ReactNode;
}) {
  const [fetchedLogos, setFetchedLogos] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    if (assets) return;
    const controller = new AbortController();

    async function loadLogos() {
      const response = await fetch(appPath("/api/prices"), { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error(`Asset logos could not be loaded (${response.status}).`);
      const result: unknown = await response.json();
      if (
        typeof result !== "object" ||
        result === null ||
        !("marketAssets" in result) ||
        !Array.isArray(result.marketAssets)
      ) {
        throw new Error("Asset logo response is invalid.");
      }
      const logos = new Map<string, string>();
      for (const item of result.marketAssets) {
        if (
          typeof item === "object" &&
          item !== null &&
          "symbol" in item &&
          typeof item.symbol === "string" &&
          "logoUrl" in item &&
          typeof item.logoUrl === "string"
        ) {
          logos.set(item.symbol, item.logoUrl);
        }
      }
      setFetchedLogos(logos);
    }

    void loadLogos().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "AbortError") return;
      console.error("Explorer asset logos could not be loaded.", error);
    });
    return () => controller.abort();
  }, [assets]);

  const logos = useMemo(
    () => assets
      ? new Map(assets.flatMap((asset) => asset.logoUrl ? [[asset.symbol, asset.logoUrl] as const] : []))
      : fetchedLogos,
    [assets, fetchedLogos],
  );
  return <AssetLogoUrls.Provider value={logos}>{children}</AssetLogoUrls.Provider>;
}

export function AssetLogo({
  symbol,
  asset,
  size = "md",
}: {
  symbol: string;
  asset?: Asset;
  size?: "sm" | "md" | "lg";
}) {
  const logos = useContext(AssetLogoUrls);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [failedNetworkUrl, setFailedNetworkUrl] = useState<string | null>(null);
  const networkSymbol = asset ? NetworkLogoSymbols[asset] : undefined;
  const networkLogoUrl = networkSymbol
    ? logos.get(networkSymbol) ?? BuiltInAssetLogoUrls[networkSymbol]
    : undefined;
  const logoUrl = logos.get(symbol) ?? BuiltInAssetLogoUrls[symbol];
  const logoSize = size === "sm" ? 30 : size === "lg" ? 62 : 36;
  const fallbacks: Record<string, string> = {
    BTC: "₿",
    ETH: "◆",
    USDC: "$",
    SOL: "S",
    CRO: "C",
    BNB: "B",
    USDT: "₮",
    TRX: "T",
    DOGE: "Ð",
    LTC: "Ł",
    XRP: "X",
    SNDK: "S",
    NVDA: "N",
    DRAM: "R",
    SKHX: "SK",
    SMSN: "S",
    MSTR: "₿",
    AMZN: "a",
    MSFT: "⊞",
    INTC: "i",
    AMD: "A",
    COIN: "C",
    AAPL: "●",
    GOOGL: "G",
    TSLA: "T",
    SP500: "S&P",
    PLATINUM: "Pt",
    NATGAS: "N",
    BRENTOIL: "●",
    WTIOIL: "●",
    COPPER: "Cu",
    GOLD: "Au",
    SILVER: "Ag",
    PALLADIUM: "Pd",
  };
  const fallback = fallbacks[symbol] ?? symbol.slice(0, 1);

  return (
    <span className={`asset-mark asset-mark-${symbol.toLowerCase()} asset-mark-${size}`} aria-hidden="true">
      {logoUrl && failedUrl !== logoUrl
        ? <Image
            src={logoUrl.startsWith("/") ? appPath(logoUrl) : logoUrl}
            alt=""
            width={logoSize}
            height={logoSize}
            unoptimized
            sizes={`${logoSize}px`}
            className="asset-logo-image"
            onError={() => setFailedUrl(logoUrl)}
          />
        : fallback}
      {networkLogoUrl && (
        <span className="asset-mark-network-badge">
          {failedNetworkUrl === networkLogoUrl
            ? <span className="asset-mark-network-fallback">{networkSymbol?.slice(0, 1)}</span>
            : <Image
                src={networkLogoUrl.startsWith("/") ? appPath(networkLogoUrl) : networkLogoUrl}
                alt=""
                fill
                unoptimized
                sizes="16px"
                onError={() => setFailedNetworkUrl(networkLogoUrl)}
              />}
        </span>
      )}
    </span>
  );
}
