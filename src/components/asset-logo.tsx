"use client";

import Image from "next/image";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { MarketAssetQuote } from "@/lib/market-catalog";
import type { Asset } from "@/lib/constants";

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
const NetworkLogoUrls: Partial<Record<Asset, string>> = {
  USDT_ETH: BuiltInAssetLogoUrls.ETH,
  USDT_SOL: BuiltInAssetLogoUrls.SOL,
  USDT_BNB: BuiltInAssetLogoUrls.BNB,
  USDT_TRON: BuiltInAssetLogoUrls.TRX,
};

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
  asset,
  size = "md",
}: {
  symbol: string;
  asset?: Asset;
  size?: "sm" | "md" | "lg";
}) {
  const logos = useContext(AssetLogoUrls);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const networkLogoUrl = asset ? NetworkLogoUrls[asset] : undefined;
  const logoUrl = networkLogoUrl
    ? BuiltInAssetLogoUrls.USDT
    : logos.get(symbol) ?? BuiltInAssetLogoUrls[symbol];
  const logoSize = size === "sm" ? 30 : size === "lg" ? 62 : 46;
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
            src={logoUrl}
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
          <Image src={networkLogoUrl} alt="" fill unoptimized sizes="16px" />
        </span>
      )}
    </span>
  );
}
