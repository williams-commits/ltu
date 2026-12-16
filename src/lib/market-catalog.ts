export type MarketCategory = "crypto" | "rwa";

export type MarketAssetDefinition = {
  id: string;
  symbol: string;
  name: string;
  category: MarketCategory;
  walletSupported: boolean;
};

export const MARKET_ASSET_CATALOG: readonly MarketAssetDefinition[] = [
  { id: "bitcoin", symbol: "BTC", name: "Bitcoin", category: "crypto", walletSupported: true },
  { id: "ethereum", symbol: "ETH", name: "Ethereum", category: "crypto", walletSupported: true },
  { id: "usd-coin", symbol: "USDC", name: "USD Coin", category: "crypto", walletSupported: true },
  { id: "crypto-com-chain", symbol: "CRO", name: "Cronos", category: "crypto", walletSupported: true },
  { id: "solana", symbol: "SOL", name: "Solana", category: "crypto", walletSupported: true },
  { id: "cardano", symbol: "ADA", name: "Cardano", category: "crypto", walletSupported: false },
  { id: "chainlink", symbol: "LINK", name: "Chainlink", category: "crypto", walletSupported: false },
  { id: "litecoin", symbol: "LTC", name: "Litecoin", category: "crypto", walletSupported: false },
  { id: "ripple", symbol: "XRP", name: "XRP", category: "crypto", walletSupported: false },
  { id: "dogecoin", symbol: "DOGE", name: "Dogecoin", category: "crypto", walletSupported: false },
  { id: "pax-gold", symbol: "PAXG", name: "PAX Gold", category: "rwa", walletSupported: false },
  { id: "tether-gold", symbol: "XAUT", name: "Tether Gold", category: "rwa", walletSupported: false },
  { id: "ondo-finance", symbol: "ONDO", name: "Ondo", category: "rwa", walletSupported: false },
];

export type MarketAssetQuote = MarketAssetDefinition & {
  priceUsd: number | null;
  change24h: number | null;
  logoUrl: string | null;
};

export const CURRENCY_PAIR_CATALOG = [
  { base: "EUR", quote: "USD", symbol: "EUR/USD", name: "Euro / US Dollar" },
  { base: "GBP", quote: "USD", symbol: "GBP/USD", name: "British Pound / US Dollar" },
  { base: "USD", quote: "JPY", symbol: "USD/JPY", name: "US Dollar / Japanese Yen" },
] as const;

export type CurrencyPairQuote = (typeof CURRENCY_PAIR_CATALOG)[number] & {
  rate: number | null;
  date: string | null;
};

export function emptyMarketAssets(): MarketAssetQuote[] {
  return MARKET_ASSET_CATALOG.map((asset) => ({
    ...asset,
    priceUsd: null,
    change24h: null,
    logoUrl: null,
  }));
}

export function emptyCurrencyPairs(): CurrencyPairQuote[] {
  return CURRENCY_PAIR_CATALOG.map((pair) => ({ ...pair, rate: null, date: null }));
}
