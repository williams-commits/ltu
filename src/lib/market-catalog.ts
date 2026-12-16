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
  { base: "AUD", quote: "USD", symbol: "AUD/USD", name: "Australian Dollar / US Dollar" },
  { base: "USD", quote: "CAD", symbol: "USD/CAD", name: "US Dollar / Canadian Dollar" },
  { base: "USD", quote: "CHF", symbol: "USD/CHF", name: "US Dollar / Swiss Franc" },
  { base: "NZD", quote: "USD", symbol: "NZD/USD", name: "New Zealand Dollar / US Dollar" },
  { base: "USD", quote: "CNY", symbol: "USD/CNY", name: "US Dollar / Chinese Yuan" },
  { base: "USD", quote: "HKD", symbol: "USD/HKD", name: "US Dollar / Hong Kong Dollar" },
  { base: "USD", quote: "SGD", symbol: "USD/SGD", name: "US Dollar / Singapore Dollar" },
  { base: "USD", quote: "INR", symbol: "USD/INR", name: "US Dollar / Indian Rupee" },
  { base: "USD", quote: "MXN", symbol: "USD/MXN", name: "US Dollar / Mexican Peso" },
  { base: "USD", quote: "BRL", symbol: "USD/BRL", name: "US Dollar / Brazilian Real" },
  { base: "USD", quote: "TRY", symbol: "USD/TRY", name: "US Dollar / Turkish Lira" },
  { base: "USD", quote: "ZAR", symbol: "USD/ZAR", name: "US Dollar / South African Rand" },
  { base: "USD", quote: "SEK", symbol: "USD/SEK", name: "US Dollar / Swedish Krona" },
  { base: "USD", quote: "NOK", symbol: "USD/NOK", name: "US Dollar / Norwegian Krone" },
  { base: "USD", quote: "DKK", symbol: "USD/DKK", name: "US Dollar / Danish Krone" },
  { base: "USD", quote: "PLN", symbol: "USD/PLN", name: "US Dollar / Polish Zloty" },
  { base: "EUR", quote: "GBP", symbol: "EUR/GBP", name: "Euro / British Pound" },
  { base: "EUR", quote: "JPY", symbol: "EUR/JPY", name: "Euro / Japanese Yen" },
  { base: "GBP", quote: "JPY", symbol: "GBP/JPY", name: "British Pound / Japanese Yen" },
  { base: "AUD", quote: "JPY", symbol: "AUD/JPY", name: "Australian Dollar / Japanese Yen" },
  { base: "EUR", quote: "CHF", symbol: "EUR/CHF", name: "Euro / Swiss Franc" },
  { base: "GBP", quote: "CHF", symbol: "GBP/CHF", name: "British Pound / Swiss Franc" },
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
