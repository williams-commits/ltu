import type { Asset } from "@/lib/constants";

export type MarketCategory = "crypto" | "rwa" | "stocks" | "commodities";
export type MarketProvider = "coingecko" | "yahoo-finance";

export type MarketAssetDefinition = {
  id: string;
  symbol: string;
  name: string;
  category: MarketCategory;
  walletSupported: boolean;
  provider: MarketProvider;
  providerId?: string;
  providerSymbol?: string;
  quoteCurrency?: string;
  walletAssets?: readonly Asset[];
  filters?: readonly string[];
};

export const MARKET_ASSET_CATALOG: readonly MarketAssetDefinition[] = [
  { id: "bitcoin", symbol: "BTC", name: "Bitcoin", category: "crypto", walletSupported: true, provider: "coingecko", filters: ["hot"] },
  { id: "ethereum", symbol: "ETH", name: "Ethereum", category: "crypto", walletSupported: true, provider: "coingecko" },
  { id: "usd-coin", symbol: "USDC", name: "USD Coin", category: "crypto", walletSupported: true, provider: "coingecko" },
  { id: "crypto-com-chain", symbol: "CRO", name: "Cronos", category: "crypto", walletSupported: true, provider: "coingecko", filters: ["cronos"] },
  { id: "solana", symbol: "SOL", name: "Solana", category: "crypto", walletSupported: true, provider: "coingecko" },
  { id: "binancecoin", symbol: "BNB", name: "BNB", category: "crypto", walletSupported: true, provider: "coingecko" },
  { id: "tether-ethereum", providerId: "tether", symbol: "USDT", name: "Tether · Ethereum", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["USDT_ETH"] },
  { id: "tether-solana", providerId: "tether", symbol: "USDT", name: "Tether · Solana", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["USDT_SOL"] },
  { id: "tether-tron", providerId: "tether", symbol: "USDT", name: "Tether · Tron", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["USDT_TRON"] },
  { id: "binance-bridged-usdt-bnb-smart-chain", symbol: "USDT", name: "Binance Bridged USDT · BNB Chain", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["USDT_BNB"] },
  { id: "tron", symbol: "TRX", name: "TRON", category: "crypto", walletSupported: true, provider: "coingecko" },
  { id: "cardano", symbol: "ADA", name: "Cardano", category: "crypto", walletSupported: false, provider: "coingecko" },
  { id: "chainlink", symbol: "LINK", name: "Chainlink", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["LINK"], filters: ["defi"] },
  { id: "uniswap", symbol: "UNI", name: "Uniswap", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["UNI"], filters: ["defi"] },
  { id: "litecoin", symbol: "LTC", name: "Litecoin", category: "crypto", walletSupported: true, provider: "coingecko" },
  { id: "ripple", symbol: "XRP", name: "XRP", category: "crypto", walletSupported: true, provider: "coingecko" },
  { id: "dogecoin", symbol: "DOGE", name: "Dogecoin", category: "crypto", walletSupported: true, provider: "coingecko", filters: ["memecoins", "hot"] },
  { id: "pump-fun", symbol: "PUMP", name: "Pump.fun", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["PUMP"], filters: ["memecoins", "hot"] },
  { id: "sui", symbol: "SUI", name: "Sui", category: "crypto", walletSupported: false, provider: "coingecko", filters: ["defi", "hot"] },
  { id: "world-liberty-financial", symbol: "WLFI", name: "World Liberty Financial", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["WLFI"], filters: ["defi", "hot"] },
  { id: "zcash", symbol: "ZEC", name: "Zcash", category: "crypto", walletSupported: false, provider: "coingecko" },
  { id: "fulcrom-finance", symbol: "FUL", name: "Fulcrom", category: "crypto", walletSupported: false, provider: "coingecko", filters: ["defi"] },
  { id: "pax-gold", symbol: "PAXG", name: "PAX Gold", category: "rwa", walletSupported: true, provider: "coingecko", walletAssets: ["PAXG"], filters: ["gold-silver", "precious-metals"] },
  { id: "tether-gold", symbol: "XAUT", name: "Tether Gold", category: "rwa", walletSupported: true, provider: "coingecko", walletAssets: ["XAUT"], filters: ["gold-silver", "precious-metals"] },
  { id: "ondo-finance", symbol: "ONDO", name: "Ondo", category: "rwa", walletSupported: true, provider: "coingecko", walletAssets: ["ONDO"], filters: ["defi", "hot"] },
  { id: "aave", symbol: "AAVE", name: "Aave", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["AAVE"], filters: ["defi"] },
  { id: "maker", symbol: "MKR", name: "Maker", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["MKR"], filters: ["defi"] },
  { id: "compound-governance-token", symbol: "COMP", name: "Compound", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["COMP"], filters: ["defi"] },
  { id: "curve-dao-token", symbol: "CRV", name: "Curve DAO", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["CRV"], filters: ["defi"] },
  { id: "1inch", symbol: "1INCH", name: "1inch", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["ONEINCH"], filters: ["defi"] },
  {id: "pepe", symbol: "PEPE", name: "Pepe", category: "crypto", walletSupported: true, provider: "coingecko", walletAssets: ["PEPE"], filters: ["memecoins", "hot"]},
];

export const STOCK_ASSET_CATALOG: readonly MarketAssetDefinition[] = [
  { id: "stock-sndk", symbol: "SNDK", name: "Sandisk", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "SNDK", filters: ["ai-tech", "stock-economy", "hot"] },
  { id: "stock-nvda", symbol: "NVDA", name: "NVIDIA", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "NVDA", filters: ["ai-tech", "big-brands", "hot"] },
  { id: "stock-dram", symbol: "DRAM", name: "Roundhill Memory ETF", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "DRAM", filters: ["ai-tech", "stock-economy"] },
  { id: "stock-sk-hynix", symbol: "SKHX", name: "SK Hynix", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "000660.KS", quoteCurrency: "KRW", filters: ["ai-tech", "stock-economy", "hot"] },
  { id: "stock-samsung", symbol: "SMSN", name: "Samsung Electronics", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "005930.KS", quoteCurrency: "KRW", filters: ["ai-tech", "big-brands"] },
  { id: "stock-mstr", symbol: "MSTR", name: "Strategy (MicroStrategy)", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "MSTR", filters: ["ai-tech", "stock-economy", "hot"] },
  { id: "stock-amzn", symbol: "AMZN", name: "Amazon", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "AMZN", filters: ["big-brands", "stock-economy", "hot"] },
  { id: "stock-msft", symbol: "MSFT", name: "Microsoft", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "MSFT", filters: ["ai-tech", "big-brands"] },
  { id: "stock-intc", symbol: "INTC", name: "Intel", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "INTC", filters: ["ai-tech", "stock-economy"] },
  { id: "stock-amd", symbol: "AMD", name: "AMD", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "AMD", filters: ["ai-tech", "gaming"] },
  { id: "stock-coin", symbol: "COIN", name: "Coinbase", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "COIN", filters: ["big-brands", "stock-economy", "hot"] },
  { id: "stock-aapl", symbol: "AAPL", name: "Apple", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "AAPL", filters: ["big-brands"] },
  { id: "stock-googl", symbol: "GOOGL", name: "Alphabet", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "GOOGL", filters: ["ai-tech", "big-brands"] },
  { id: "stock-tsla", symbol: "TSLA", name: "Tesla", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "TSLA", filters: ["ai-tech", "big-brands", "gaming"] },
  { id: "stock-sp500", symbol: "SP500", name: "S&P 500 Index", category: "stocks", walletSupported: false, provider: "yahoo-finance", providerSymbol: "^GSPC", filters: ["stock-economy"] },
] as const;

export const COMMODITY_ASSET_CATALOG: readonly MarketAssetDefinition[] = [
  { id: "commodity-platinum", symbol: "PLATINUM", name: "Platinum", category: "commodities", walletSupported: false, provider: "yahoo-finance", providerSymbol: "PL=F", filters: ["precious-metals"] },
  { id: "commodity-natural-gas", symbol: "NATGAS", name: "Natural Gas", category: "commodities", walletSupported: false, provider: "yahoo-finance", providerSymbol: "NG=F", filters: ["energy"] },
  { id: "commodity-brent", symbol: "BRENTOIL", name: "Brent Crude Oil", category: "commodities", walletSupported: false, provider: "yahoo-finance", providerSymbol: "BZ=F", filters: ["oil", "energy"] },
  { id: "commodity-wti", symbol: "WTIOIL", name: "WTI Crude Oil", category: "commodities", walletSupported: false, provider: "yahoo-finance", providerSymbol: "CL=F", filters: ["oil", "energy"] },
  { id: "commodity-copper", symbol: "COPPER", name: "Copper", category: "commodities", walletSupported: false, provider: "yahoo-finance", providerSymbol: "HG=F", filters: ["precious-metals"] },
  { id: "commodity-gold", symbol: "GOLD", name: "Gold", category: "commodities", walletSupported: false, provider: "yahoo-finance", providerSymbol: "GC=F", filters: ["gold-silver", "precious-metals"] },
  { id: "commodity-palladium", symbol: "PALLADIUM", name: "Palladium", category: "commodities", walletSupported: false, provider: "yahoo-finance", providerSymbol: "PA=F", filters: ["precious-metals"] },
  { id: "commodity-silver", symbol: "SILVER", name: "Silver", category: "commodities", walletSupported: false, provider: "yahoo-finance", providerSymbol: "SI=F", filters: ["gold-silver", "precious-metals"] },
] as const;

export const EXTERNAL_MARKET_ASSET_CATALOG = [
  ...STOCK_ASSET_CATALOG,
  ...COMMODITY_ASSET_CATALOG,
] as const;

export const ALL_MARKET_ASSET_CATALOG = [
  ...MARKET_ASSET_CATALOG,
  ...EXTERNAL_MARKET_ASSET_CATALOG,
] as const;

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
  changePct: number | null;
  date: string | null;
};

export function emptyMarketAssets(): MarketAssetQuote[] {
  return ALL_MARKET_ASSET_CATALOG.map((asset) => ({
    ...asset,
    priceUsd: null,
    change24h: null,
    logoUrl: null,
  }));
}

export function emptyExternalMarketAssets(): MarketAssetQuote[] {
  return EXTERNAL_MARKET_ASSET_CATALOG.map((asset) => ({
    ...asset,
    priceUsd: null,
    change24h: null,
    logoUrl: null,
  }));
}

export function emptyCurrencyPairs(): CurrencyPairQuote[] {
  return CURRENCY_PAIR_CATALOG.map((pair) => ({ ...pair, rate: null, changePct: null, date: null }));
}
