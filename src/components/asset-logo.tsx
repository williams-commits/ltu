"use client";

import Image from "next/image";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { MarketAssetQuote } from "@/lib/market-catalog";

const AssetLogoUrls = createContext<ReadonlyMap<string, string>>(new Map());

export function AssetLogoProvider({
  assets,
  children,
}: {
  assets: readonly MarketAssetQuote[];
  children: ReactNode;
}) {
  const logos = useMemo(
    () => new Map(assets.flatMap((asset) => asset.logoUrl ? [[asset.symbol, asset.logoUrl] as const] : [])),
    [assets],
  );
  return <AssetLogoUrls.Provider value={logos}>{children}</AssetLogoUrls.Provider>;
}

export function AssetLogo({
  symbol,
  size = "md",
}: {
  symbol: string;
  size?: "sm" | "md" | "lg";
}) {
  const logos = useContext(AssetLogoUrls);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const logoUrl = logos.get(symbol);
  const fallbacks: Record<string, string> = {
    BTC: "₿",
    ETH: "◆",
    USDC: "$",
    SOL: "S",
    CRO: "C",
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
        ? <Image src={logoUrl} alt="" fill sizes={size === "sm" ? "30px" : size === "lg" ? "62px" : "46px"} onError={() => setFailedUrl(logoUrl)} />
        : fallback}
    </span>
  );
}
