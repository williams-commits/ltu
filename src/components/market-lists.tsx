"use client";

import { AssetLogo } from "@/components/asset-logo";
import { Search } from "lucide-react";
import type { CurrencyPairQuote, MarketAssetQuote } from "@/lib/market-catalog";
import type { ReactNode } from "react";

const CURRENCY_FLAGS: Record<string, string> = {
  EUR: "🇪🇺",
  USD: "🇺🇸",
  GBP: "🇬🇧",
  JPY: "🇯🇵",
  AUD: "🇦🇺",
  CAD: "🇨🇦",
  CHF: "🇨🇭",
  NZD: "🇳🇿",
  CNY: "🇨🇳",
  HKD: "🇭🇰",
  SGD: "🇸🇬",
  INR: "🇮🇳",
  MXN: "🇲🇽",
  BRL: "🇧🇷",
  TRY: "🇹🇷",
  ZAR: "🇿🇦",
  SEK: "🇸🇪",
  NOK: "🇳🇴",
  DKK: "🇩🇰",
  PLN: "🇵🇱",
};

function formatUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: Math.abs(value) < 1 ? 6 : 2,
  }).format(value);
}

function renderChange(value: number | null) {
  if (value === null || !Number.isFinite(value)) {
    return <span className="market-change market-change-unavailable">Change unavailable</span>;
  }
  const roundedValue = Number(value.toFixed(2));
  if (roundedValue === 0) return <span className="market-change market-change-flat">0.00%</span>;
  const positive = roundedValue > 0;
  return (
    <span className={`market-change ${positive ? "market-change-positive" : "market-change-negative"}`}>
      {positive ? "▲" : "▼"}{Math.abs(roundedValue).toFixed(2)}%
    </span>
  );
}

export function AssetList({
  assets,
  onSelect,
}: {
  assets: readonly MarketAssetQuote[];
  onSelect?: (asset: MarketAssetQuote) => void;
}) {
  return (
    <ul className="market-screen-list" aria-label="Market listings">
      {assets.length ? assets.map((asset) => (
        <li key={asset.symbol}>
          {onSelect
            ? (
              <button className="market-screen-row" type="button" onClick={() => onSelect(asset)}>
                <AssetLogo symbol={asset.symbol} size="sm" />
                <span className="market-screen-row-copy">
                  <b>{asset.symbol}</b>
                  <small>{asset.name}</small>
                </span>
                <span className="market-screen-row-value">
                  <b>{formatUsd(asset.priceUsd)}</b>
                  {renderChange(asset.change24h)}
                </span>
              </button>
            )
            : (
              <div className="market-screen-row">
                <AssetLogo symbol={asset.symbol} size="sm" />
                <span className="market-screen-row-copy">
                  <b>{asset.symbol}</b>
                  <small>{asset.name}</small>
                </span>
                <span className="market-screen-row-value">
                  <b>{formatUsd(asset.priceUsd)}</b>
                  {renderChange(asset.change24h)}
                </span>
              </div>
            )}
        </li>
      )) : <li className="market-list-empty">No matching listings.</li>}
    </ul>
  );
}

export function MarketTrendingCarousel({
  assets,
  onSelect,
}: {
  assets: readonly MarketAssetQuote[];
  onSelect?: (asset: MarketAssetQuote) => void;
}) {
  return (
    <ul className="market-trending-list" aria-label="Trending market assets">
      {assets.length ? assets.map((asset, index) => {
        const content = (
          <>
            <span className="market-trending-watermark"><AssetLogo symbol={asset.symbol} size="lg" /></span>
            <span className="market-trending-identity">
              <AssetLogo symbol={asset.symbol} size="sm" />
              <b>{asset.symbol}</b>
            </span>
            <span className="market-trending-price">{formatUsd(asset.priceUsd)}</span>
            {renderChange(asset.change24h)}
          </>
        );
        return (
          <li key={asset.symbol}>
            {onSelect
              ? <button className="market-trending-card" data-tone={index % 4} type="button" onClick={() => onSelect(asset)}>{content}</button>
              : <div className="market-trending-card" data-tone={index % 4}>{content}</div>}
          </li>
        );
      }) : <li className="market-trending-empty">Market data is not available yet.</li>}
    </ul>
  );
}

export function MarketFilterBar<Value extends string>({
  options,
  value,
  onChange,
  searchOpen,
  onSearchClick,
}: {
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
  searchOpen: boolean;
  onSearchClick: () => void;
}) {
  return (
    <div className="market-filter-rail">
      <div className="market-filter-list" role="group" aria-label="Filter market listings">
        {options.map((option) => (
          <button
            className="market-filter-chip"
            type="button"
            aria-pressed={value === option.value}
            key={option.value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <button
        className="market-search-toggle"
        type="button"
        aria-label={searchOpen ? "Close market search" : "Search markets"}
        aria-expanded={searchOpen}
        onClick={onSearchClick}
      >
        <Search size={16} />
      </button>
    </div>
  );
}

function formatRate(pair: CurrencyPairQuote): string {
  if (pair.rate === null || !Number.isFinite(pair.rate)) return "—";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: pair.quote === "JPY" ? 2 : 4,
  }).format(pair.rate);
}

function CurrencyPairFlags({ base, quote, ticker = false }: { base: string; quote: string; ticker?: boolean }) {
  return (
    <span className={`currency-pair-mark${ticker ? " currency-pair-mark-ticker" : ""}`} aria-hidden="true">
      <span className="currency-flag">{CURRENCY_FLAGS[base] ?? base}</span>
      <span className="currency-flag">{CURRENCY_FLAGS[quote] ?? quote}</span>
    </span>
  );
}

function renderTickerChange(value: number | null): ReactNode {
  if (value === null || !Number.isFinite(value)) {
    return <span className="market-ticker-change market-change-unavailable">—</span>;
  }
  const roundedValue = Number(value.toFixed(2));
  if (roundedValue === 0) return <span className="market-ticker-change market-change-flat">0.00%</span>;
  const positive = roundedValue > 0;
  return (
    <span className={`market-ticker-change ${positive ? "market-change-positive" : "market-change-negative"}`}>
      {positive ? "▲" : "▼"}{Math.abs(roundedValue).toFixed(2)}%
    </span>
  );
}

export function MarketTickerBanner({
  assets,
  pairs,
}: {
  assets: readonly MarketAssetQuote[];
  pairs: readonly CurrencyPairQuote[];
}) {
  const items = [
    ...assets.map((asset) => ({
      key: `asset-${asset.symbol}`,
      content: (
        <>
          <span className="market-ticker-asset"><AssetLogo symbol={asset.symbol} size="sm" /><b>{asset.symbol}</b></span>
          <span className="market-ticker-value">{formatUsd(asset.priceUsd)}</span>
          {renderTickerChange(asset.change24h)}
        </>
      ),
    })),
    ...pairs.map((pair) => ({
      key: `pair-${pair.symbol}`,
      content: (
        <>
          <span className="market-ticker-pair"><CurrencyPairFlags base={pair.base} quote={pair.quote} ticker /><b>{pair.symbol}</b></span>
          <span className="market-ticker-value">{formatRate(pair)}</span>
        </>
      ),
    })),
  ];

  return (
    <div className="market-ticker-banner" aria-label="Market price ticker">
      <span className="market-ticker-title">Market</span>
      <div className="market-ticker-window" aria-live="off">
        {items.length ? (
          <div className="market-ticker-track">
            {[false, true].map((duplicate) => (
              <div className="market-ticker-group" aria-hidden={duplicate || undefined} key={String(duplicate)}>
                {items.map((item) => <span className="market-ticker-item" key={item.key}>{item.content}</span>)}
              </div>
            ))}
          </div>
        ) : <span className="market-ticker-unavailable">Market data unavailable</span>}
      </div>
    </div>
  );
}

export function CurrencyPairList({ pairs }: { pairs: readonly CurrencyPairQuote[] }) {
  return (
    <ul className="market-screen-list currency-pair-list" aria-label="Foreign exchange reference rates">
      {pairs.length ? pairs.map((pair) => (
        <li className="market-screen-row" key={pair.symbol}>
          <CurrencyPairFlags base={pair.base} quote={pair.quote} />
          <span className="market-screen-row-copy">
            <b>{pair.symbol}</b>
            <small>{pair.name}</small>
          </span>
          <span className="market-screen-row-value">
            <b>{formatRate(pair)}</b>
            <small>{pair.date ? `Reference · ${pair.date}` : "Reference rate unavailable"}</small>
          </span>
        </li>
      )) : <li className="market-list-empty">No matching currency pairs.</li>}
    </ul>
  );
}
