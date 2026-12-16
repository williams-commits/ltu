"use client";

import { AssetLogo } from "@/components/asset-logo";
import type { CurrencyPairQuote, MarketAssetQuote } from "@/lib/market-catalog";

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
  onSelect?: (symbol: string) => void;
}) {
  return (
    <div className="asset-list market-full-list" role="list">
      {assets.length ? assets.map((asset) => {
        const content = (
          <>
            <AssetLogo symbol={asset.symbol} />
            <span className="asset-row-copy">
              <b>{asset.name}</b>
              <small>{asset.symbol} · {asset.walletSupported ? "Wallet asset" : "Market only"}</small>
            </span>
            <span className="asset-row-value">
              <b>{formatUsd(asset.priceUsd)}</b>
              {renderChange(asset.change24h)}
            </span>
          </>
        );
        return asset.walletSupported && onSelect
          ? <button className="asset-row market-asset-row" key={asset.symbol} onClick={() => onSelect(asset.symbol)} role="listitem">{content}</button>
          : <div className="asset-row market-asset-row" key={asset.symbol} role="listitem">{content}</div>;
      }) : <p className="market-list-empty">No assets match your search.</p>}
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

export function CurrencyPairList({ pairs }: { pairs: readonly CurrencyPairQuote[] }) {
  return (
    <div className="asset-list currency-pair-list" role="list">
      {pairs.length ? pairs.map((pair) => (
        <div className="asset-row currency-pair-row" key={pair.symbol} role="listitem">
          <span className="currency-pair-mark" aria-hidden="true">
            <i>{pair.base}</i><i>{pair.quote}</i>
          </span>
          <span className="asset-row-copy">
            <b>{pair.symbol}</b>
            <small>{pair.name}</small>
          </span>
          <span className="asset-row-value">
            <b>{formatRate(pair)}</b>
            <small>{pair.date ? `Reference · ${pair.date}` : "Reference rate unavailable"}</small>
          </span>
        </div>
      )) : <p className="market-list-empty">No pairs match your search.</p>}
    </div>
  );
}
