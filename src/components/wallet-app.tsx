"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  ChartCandlestick,
  ChartNoAxesCombined,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  CircleHelp,
  Clock3,
  Copy,
  Delete,
  Download,
  Eye,
  EyeOff,
  Headphones,
  LockKeyhole,
  Leaf,
  MoreHorizontal,
  Plus,
  Paperclip,
  QrCode,
  Rocket,
  ScanLine,
  Search,
  Send,
  Settings,
  SlidersHorizontal,
  ShieldCheck,
  Timer,
  Wallet as WalletIcon,
  X,
} from "lucide-react";
import { Wallet as EthersWallet } from "ethers";
import * as ecc from "tiny-secp256k1";
import nacl from "tweetnacl";
import { QRCodeSVG } from "qrcode.react";
import Link from "next/link";
import {
  createMnemonic,
  deriveWallet,
  DerivedWallet,
  validateMnemonic,
} from "@/lib/crypto/derivation";
import { AssetLogo, AssetLogoProvider } from "@/components/asset-logo";
import { AppHeader, PageHeader, UltBrand } from "@/components/headers";
import Image from "next/image";
import { readJsonObjectResponse } from "@/lib/client/auth-response";
import { validateAddress } from "@/lib/address";
import {
  AssetList,
  CurrencyPairList,
  CurrencyPairTrendingCarousel,
  MarketFilterBar,
  MarketTrendingCarousel,
} from "@/components/market-lists";
import {
  decryptKeystore,
  deleteLocalWallet,
  encryptKeystore,
  getActiveLocalWalletId,
  getNextLocalWalletName,
  listLocalWallets,
  loadLocalKeystore,
  renameLocalWallet,
  saveLocalKeystore,
  selectLocalWallet,
  type EncryptedKeystore,
  type LocalWalletRecord,
} from "@/lib/client/keystore";
import { ASSET_DECIMALS, FEES, NETWORK, type Chain } from "@/lib/constants";
import { appPath } from "@/lib/app-path";
import { ASSET_METADATA, getAssetDisplaySymbol, getAssetName, getAssetSymbol, isAsset, SUPPORTED_ASSETS } from "@/lib/asset-metadata";
import {
  DEFAULT_VISIBLE_ASSETS,
  getOrderedVisibleAssets,
  readVisibleAssets,
} from "@/lib/wallet-asset-visibility";
import { calculateSwapFeeBase, maximumSwapInputBase, SWAP_FEE_BPS } from "@/lib/swap-engine";
import { getExplorerNetwork } from "@/lib/explorer-networks";
import {
  emptyCurrencyPairs,
  emptyMarketAssets,
  type CurrencyPairQuote,
  type MarketAssetQuote,
} from "@/lib/market-catalog";
import { canonicalPayload, SignedPayload } from "@/lib/ledger";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Asset = keyof typeof ASSET_DECIMALS;
type MarketTab = "stocks" | "crypto" | "commodities" | "fx" | "hot" | "perps";
type MarketFilter =
  | "all"
  | "ai-tech"
  | "big-brands"
  | "stock-economy"
  | "gaming"
  | "cronos"
  | "memecoins"
  | "defi"
  | "gold-silver"
  | "oil"
  | "energy"
  | "precious-metals"
  | "majors"
  | "crosses"
  | "stocks"
  | "crypto"
  | "commodities";
type View =
  | "home"
  | "markets"
  | "market-asset"
  | "perps"
  | "wallet"
  | "token-management"
  | "activity"
  | "settings"
  | "swap"
  | "send-address"
  | "send-amount"
  | "send-review"
  | "receive"
  | "earn"
  | "support"
  | "asset";
type TokenPickerTarget = "receive" | "swap-from" | "swap-to" | "detail" | "earn";
type PriceMap = Record<Asset, number | null>;
type PriceChanges = Record<Asset, number | null>;
type NavigationTab = {
  id: "home" | "markets" | "asset" | "swap" | "wallet";
  label: string;
  Icon: typeof WalletIcon;
};
type WalletAddress = { chain: string; address: string };
type TransactionRow = {
  simHash: string;
  type: string;
  asset: Asset;
  amountBase: string;
  feeBase: string;
  status: string;
  confirmations: number;
  createdAt: string;
  from: string;
  to: string;
};
type InternalSwapQuote = {
  quoteId: string;
  fromAsset: Asset;
  toAsset: Asset;
  amountInBase: string;
  amountOutBase: string;
  fromPriceUsd: string;
  toPriceUsd: string;
  fromAddress: string;
  inputTreasuryAddress: string;
  nonce: number;
  expiresAt: string;
  feeBase: string;
  network: typeof NETWORK;
};
type EarnPoolState = {
  asset: Asset;
  apyBps: number;
  maxTvlBase: string;
  tvlBase: string;
  availableBase: string;
  rewardReserveBase: string;
  fromAddress: string | null;
  nonce: number | null;
};
type EarnPositionState = {
  id: string;
  asset: Asset;
  principalBase: string;
  accruedRewardsBase: string;
  claimableBase: string;
  apyBps: number;
  createdAt: string;
  closedAt: string | null;
};
type SupportMessageRow = {
  id: string;
  conversationId: string;
  senderRole: "USER" | "ADMIN";
  body: string;
  createdAt: string;
};
type SupportConversationRow = {
  id: string;
  userWalletId: string;
  subject: string;
  status: "OPEN" | "CLOSED";
  createdAt: string;
  updatedAt: string;
  messages: SupportMessageRow[];
  _count?: { messages: number };
};
const ASSETS: Asset[] = SUPPORTED_ASSETS;

const PERPS_PAIR_OPTIONS = [
  { symbol: "BTC", leverage: "100x" },
  { symbol: "ETH", leverage: "50x" },
  { symbol: "SOL", leverage: "20x" },
  { symbol: "XRP", leverage: "10x" },
  { symbol: "LINK", leverage: "10x" },
  { symbol: "DOGE", leverage: "10x" },
  { symbol: "SUI", leverage: "10x" },
  { symbol: "UNI", leverage: "10x" },
] as const;
const MAJOR_FX_PAIRS = new Set(["EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "AUD/USD", "USD/CAD", "NZD/USD"]);
const ASSET_NAMES = Object.fromEntries(ASSETS.map((asset) => [asset, getAssetName(asset)])) as Record<Asset, string>;
const FALLBACK_PRICES: PriceMap = {
  BTC: 96420,
  ETH: 3521,
  USDC: 1,
  CRO: 0.12,
  SOL: 198,
  BNB: null,
  USDT_ETH: null,
  USDT_SOL: null,
  USDT_BNB: null,
  TRX: null,
  USDT_TRON: null,
  DOGE: null,
  LTC: null,
  XRP: null,
  LINK: null,
  UNI: null,
  PUMP: null,
  WLFI: null,
  PAXG: null,
  XAUT: null,
  ONDO: null,
  AAVE: null,
  MKR: null,
  COMP: null,
  CRV: null,
  ONEINCH: null,
  PEPE: null,
};
const NO_PRICE_CHANGES: PriceChanges = Object.fromEntries(ASSETS.map((asset) => [asset, null])) as PriceChanges;
const TABS: NavigationTab[] = [
  { id: "home", label: "Explore", Icon: ScanLine },
  { id: "markets", label: "Markets", Icon: ChartNoAxesCombined },
  { id: "asset", label: "Perps", Icon: ChartCandlestick },
  { id: "swap", label: "Swap", Icon: ArrowLeftRight },
];
const ASSETS_TAB: NavigationTab = { id: "wallet", label: "Assets", Icon: WalletIcon };

function bytesFromHex(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/.{1,2}/g)?.map((pair) => Number.parseInt(pair, 16)) ?? []);
}

function hexFromBytes(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function formatBase(value: string, asset: Asset, maxFraction = 6): string {
  const decimals = ASSET_DECIMALS[asset];
  const units = BigInt(value);
  const scale = BigInt(10) ** BigInt(decimals);
  const whole = units / scale;
  const fraction = (units % scale).toString().padStart(decimals, "0").slice(0, maxFraction);
  const trimmed = fraction.replace(/0+$/, "");
  return trimmed ? `${whole.toLocaleString("en-US")}.${trimmed}` : whole.toLocaleString("en-US");
}

function amountToBase(value: string, asset: Asset): string {
  const normalized = value.replace(",", ".");
  if (!/^\d*\.?\d*$/.test(normalized)) throw new Error("Enter a valid amount");
  const [whole = "0", fraction = ""] = normalized.split(".");
  const decimals = ASSET_DECIMALS[asset];
  if (fraction.length > decimals) throw new Error(`Maximum precision is ${decimals} decimal places`);
  return (
    BigInt(whole || "0") * BigInt(10) ** BigInt(decimals) +
    BigInt((fraction + "0".repeat(decimals)).slice(0, decimals))
  ).toString();
}

function formatUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: Math.abs(value) < 1 ? 6 : 2,
  }).format(value);
}

function formatPerpsChange(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "Change unavailable";
  const roundedValue = Number(value.toFixed(2));
  return `${roundedValue > 0 ? "+" : ""}${roundedValue.toFixed(2)}%`;
}

function formatPerpsPrice(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: value >= 10 ? 2 : 4,
  }).format(value);
}

function baseAmountAsNumber(value: string, asset: Asset): number {
  return Number(BigInt(value)) / 10 ** ASSET_DECIMALS[asset];
}

function MarketChange({ value }: { value: number | null }) {
  if (value === null || !Number.isFinite(value)) {
    return <span className="market-change market-change-unavailable">—</span>;
  }
  const roundedValue = Number(value.toFixed(2));
  if (roundedValue === 0) return <span className="market-change market-change-flat">0.00%</span>;
  const positive = roundedValue > 0;
  return (
    <span className={`market-change ${positive ? "market-change-positive" : "market-change-negative"}`}>
      <span aria-hidden="true">{positive ? "▲" : "▼"}</span>{Math.abs(roundedValue).toFixed(2)}%
    </span>
  );
}

function shortenAddress(address: string): string {
  if (address.length < 20) return address;
  return `${address.slice(0, 9)}…${address.slice(-7)}`;
}

function AssetMark({ asset, size = "md" }: { asset: string; size?: "sm" | "md" | "lg" }) {
  return <AssetLogo symbol={getAssetSymbol(asset)} asset={isAsset(asset) ? asset : undefined} size={size} />;
}

function getAssetForSymbol(symbol: string): Asset | undefined {
  return ASSETS.find((asset) => getAssetSymbol(asset) === symbol);
}

function getAssetForMarketQuote(asset: MarketAssetQuote): Asset | undefined {
  return asset.walletAssets?.[0] ?? getAssetForSymbol(asset.symbol);
}

function getWalletKeyForChain(keys: DerivedWallet, chain: Chain): DerivedWallet[keyof Omit<DerivedWallet, "mnemonic" | "walletId">] {
  if (chain === "BTC") return keys.btc;
  if (chain === "SOL") return keys.sol;
  if (chain === "TRON") return keys.trx;
  if (chain === "DOGE") return keys.doge;
  if (chain === "LTC") return keys.ltc;
  if (chain === "XRP") return keys.xrp;
  if (chain === "BNB") return keys.bnb;
  if (chain === "CRO") return keys.cro;
  return keys.eth;
}

async function signWalletPayload(
  payload: SignedPayload,
  walletKey: DerivedWallet[keyof Omit<DerivedWallet, "mnemonic" | "walletId">],
): Promise<string> {
  const canonical = canonicalPayload(payload);
  if (payload.chain === "ETH" || payload.chain === "CRO" || payload.chain === "BNB" || payload.chain === "TRON") {
    return new EthersWallet(walletKey.privateKey).signMessage(canonical);
  }
  if (payload.chain === "BTC" || payload.chain === "DOGE" || payload.chain === "LTC" || payload.chain === "XRP") {
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical)));
    return hexFromBytes(ecc.sign(hash, bytesFromHex(walletKey.privateKey)));
  }
  const keyPair = nacl.sign.keyPair.fromSeed(bytesFromHex(walletKey.privateKey));
  return hexFromBytes(nacl.sign.detached(new TextEncoder().encode(canonical), keyPair.secretKey));
}

type AuthCarouselToken = {
  image: string;
  left?: number;
  right?: number;
  top: number;
  size: number;
  rotation: number;
  delay: number;
  floatDelay: number;
};

type AuthCarouselSpark = {
  left?: number;
  right?: number;
  top: number;
  size: number;
  delay: number;
};

type AuthCarouselSlide = {
  id: string;
  image: string;
  alt: string;
  tokens: AuthCarouselToken[];
  sparks: AuthCarouselSpark[];
};

const AUTH_CAROUSEL_SLIDES: AuthCarouselSlide[] = [
  {
    id: "bitcoin",
    image: "/row/auth-card-bitcoin-hd.webp",
    alt: "Bitcoin and digital assets",
    tokens: [
      { image: "/row/smalls/bitcoin-coin-v2.png", left: 25, top: 57, size: 102, rotation: -10, delay: 0.08, floatDelay: -0.6 },
      { image: "/row/smalls/ethereum-coin-v2.png", right: 20, top: 306, size: 116, rotation: 9, delay: 0.18, floatDelay: -1.4 },
    ],
    sparks: [
      { left: 35, top: 282, size: 24, delay: 0.24 },
      { right: 30, top: 126, size: 31, delay: 0.3 },
    ],
  },
  {
    id: "world",
    image: "/row/auth-card-world-hd.webp",
    alt: "Markets and world events",
    tokens: [
      { image: "/row/smalls/invesco-coin-v2.png", left: 34, top: 76, size: 88, rotation: -12, delay: 0.08, floatDelay: -1.1 },
      { image: "/row/smalls/sp500-coin-v2.png", right: 35, top: 318, size: 84, rotation: 10, delay: 0.18, floatDelay: -0.2 },
    ],
    sparks: [
      { right: 31, top: 123, size: 31, delay: 0.26 },
      { left: 49, top: 304, size: 20, delay: 0.32 },
    ],
  },
  {
    id: "gold",
    image: "/row/auth-card-gold-hd.webp",
    alt: "Gold and alternative assets",
    tokens: [
      { image: "/row/smalls/oil-coin-v2.png", left: 32, top: 174, size: 92, rotation: -10, delay: 0.08, floatDelay: -0.8 },
      { image: "/row/smalls/gold-coin-v2.png", right: 36, top: 316, size: 88, rotation: 9, delay: 0.18, floatDelay: -1.5 },
    ],
    sparks: [
      { left: 32, top: 74, size: 31, delay: 0.25 },
      { right: 28, top: 283, size: 23, delay: 0.31 },
    ],
  },
  {
    id: "markets",
    image: "/row/auth-card-markets-hd.webp",
    alt: "Live market charts",
    tokens: [
      { image: "/row/smalls/tesla-coin-v2.png", left: 33, top: 268, size: 90, rotation: -11, delay: 0.08, floatDelay: -0.3 },
      { image: "/row/smalls/nvidia-coin-v2.png", right: 29, top: 286, size: 102, rotation: 9, delay: 0.18, floatDelay: -1.2 },
    ],
    sparks: [
      { right: 28, top: 128, size: 31, delay: 0.25 },
      { left: 30, top: 352, size: 23, delay: 0.31 },
    ],
  },
  {
    id: "sports",
    image: "/row/auth-card-sports-hd.webp",
    alt: "Sports and predictions",
    tokens: [
      { image: "/row/smalls/soccer-coin-v2.png", left: 33, top: 96, size: 91, rotation: -10, delay: 0.08, floatDelay: -1.5 },
      { image: "/row/smalls/american-football-v2.png", right: 25, top: 194, size: 103, rotation: 9, delay: 0.15, floatDelay: -0.6 },
      { image: "/row/smalls/basketball-coin-v2.png", right: 47, top: 330, size: 82, rotation: 6, delay: 0.22, floatDelay: -1 },
    ],
    sparks: [
      { right: 28, top: 110, size: 29, delay: 0.28 },
      { left: 27, top: 291, size: 27, delay: 0.34 },
    ],
  },
];

function AuthCarousel() {
  const [activeIndex, setActiveIndex] = useState(2);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const activeSlide = AUTH_CAROUSEL_SLIDES[activeIndex];

  useEffect(() => {
    if (hovered || focused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % AUTH_CAROUSEL_SLIDES.length);
    }, 5600);
    return () => window.clearInterval(timer);
  }, [focused, hovered]);

  return (
    <section
      className="auth-carousel"
      aria-label="Ult Wallet highlights"
      aria-roledescription="carousel"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={() => setFocused(false)}
    >
      {AUTH_CAROUSEL_SLIDES.map((slide, index) => {
        const distance = (index - activeIndex + AUTH_CAROUSEL_SLIDES.length) % AUTH_CAROUSEL_SLIDES.length;
        const position = distance === 0
          ? "active"
          : distance === 1
            ? "next"
            : distance === AUTH_CAROUSEL_SLIDES.length - 1
              ? "previous"
              : "hidden";
        return (
          <div
            className={`auth-scene-card auth-scene-card-${position}`}
            aria-hidden={position !== "active"}
            key={slide.id}
          >
            <Image
              className="auth-scene-image"
              src={appPath(slide.image)}
              alt={position === "active" ? slide.alt : ""}
              fill
              sizes="(max-width: 430px) 69vw, 280px"
              loading="eager"
            />
          </div>
        );
      })}
      <div className="auth-carousel-decorations" aria-hidden="true" key={activeSlide.id}>
        {activeSlide.tokens.map((token) => (
          <span
            className="auth-float-token"
            key={token.image}
            style={{
              left: token.left,
              right: token.right,
              top: token.top,
              width: token.size,
              height: token.size,
              animationDelay: `${token.delay}s`,
            }}
          >
            <span className="auth-float-token-inner" style={{ transform: `rotate(${token.rotation}deg)` }}>
              <Image
                className="auth-float-token-image"
                src={appPath(token.image)}
                alt=""
                fill
                sizes={`${token.size}px`}
                draggable={false}
                style={{ animationDelay: `${token.floatDelay}s` }}
              />
            </span>
          </span>
        ))}
        {activeSlide.sparks.map((spark, index) => (
          <span
            className="auth-carousel-spark"
            key={`${spark.top}-${index}`}
            style={{
              left: spark.left,
              right: spark.right,
              top: spark.top,
              width: spark.size,
              height: spark.size,
              animationDelay: `${spark.delay}s`,
            }}
          >
            <Image
              className="auth-carousel-spark-image"
              src={appPath("/row/smalls/sparks/spark-cyan-v2.png")}
              alt=""
              fill
              sizes={`${spark.size}px`}
              draggable={false}
            />
          </span>
        ))}
      </div>
    </section>
  );
}

type WalletWorkflowProgressData = {
  label: string;
  step: number;
  total: number;
};

function WalletWorkflowHeader({
  onBack,
  actionLabel,
  onAction,
  actionDisabled,
}: {
  onBack: () => void;
  actionLabel?: string;
  onAction?: () => void;
  actionDisabled?: boolean;
}) {
  return (
    <header className="passcode-topbar">
      <button type="button" className="passcode-back" onClick={onBack}>
        <ChevronLeft size={20} aria-hidden="true" />
        <span>Ult</span>
      </button>
      {actionLabel && onAction ? (
        <button type="button" className="passcode-reset" onClick={onAction} disabled={actionDisabled}>
          {actionLabel}
        </button>
      ) : <span aria-hidden="true" />}
    </header>
  );
}

function WalletWorkflowProgress({ label, step, total }: WalletWorkflowProgressData) {
  const percent = Math.round((step / total) * 100);
  return (
    <div className="wallet-workflow-progress">
      <div className="progress-caption">
        <span>{label}</span>
        <span>STEP {step} OF {total}</span>
      </div>
      <div
        className="progress-track"
        role="progressbar"
        aria-label={`${label} progress`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={step}
      >
        <div style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function PasscodeEntryScreen({
  title,
  subtitle,
  progress,
  value,
  confirming,
  status,
  busy,
  footer,
  onDigit,
  onDelete,
  onReset,
  onBack,
}: {
  title: string;
  subtitle: string;
  progress?: WalletWorkflowProgressData;
  value: string;
  confirming: boolean;
  status: string;
  busy: boolean;
  footer?: ReactNode;
  onDigit: (digit: string) => void;
  onDelete: () => void;
  onReset: () => void;
  onBack: () => void;
}) {
  return (
    <div className={`passcode-entry${progress ? " has-workflow-progress" : ""}`}>
      <WalletWorkflowHeader onBack={onBack} actionLabel="Reset" onAction={onReset} actionDisabled={busy} />
      {progress && <WalletWorkflowProgress {...progress} />}
      <div className="passcode-heading">
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      <div className="passcode-indicators" role="group" aria-label={`Passcode: ${value.length} of 6 digits entered`}>
        {Array.from({ length: 6 }, (_, index) => (
          <span className={index < value.length ? "is-filled" : ""} key={index} aria-hidden="true" />
        ))}
      </div>
      {confirming && <p className="passcode-confirm-prompt">Enter your passcode again to confirm</p>}
      {status && <p className="passcode-status" role="alert">{status}</p>}
      <div className="passcode-keypad" aria-label="Passcode keypad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
          <button type="button" key={digit} onClick={() => onDigit(digit)} disabled={busy} aria-label={`Digit ${digit}`}>
            {digit}
          </button>
        ))}
        <span aria-hidden="true" />
        <button type="button" onClick={() => onDigit("0")} disabled={busy} aria-label="Digit 0">0</button>
        <button type="button" onClick={onDelete} disabled={busy || value.length === 0} aria-label="Delete last digit">
          <Delete size={27} aria-hidden="true" />
        </button>
      </div>
      {footer}
    </div>
  );
}

function RestoreImportScreen({
  mnemonic,
  message,
  busy,
  onMnemonicChange,
  onContinue,
  onBack,
}: {
  mnemonic: string;
  message: string;
  busy: boolean;
  onMnemonicChange: (value: string) => void;
  onContinue: () => void;
  onBack: () => void;
}) {
  const normalizedPhrase = mnemonic.trim().toLowerCase().split(/\s+/).filter(Boolean).join(" ");
  const wordCount = normalizedPhrase ? normalizedPhrase.split(" ").length : 0;
  const phraseValid = validateMnemonic(normalizedPhrase);

  return (
    <div className="passcode-entry wallet-phrase-entry">
      <WalletWorkflowHeader onBack={onBack} />
      <WalletWorkflowProgress label="IMPORT WALLET" step={2} total={2} />
      <div className="passcode-heading">
        <h1>Import existing wallet</h1>
        <p>Enter your recovery phrase in the exact order.</p>
      </div>
      <div className="wallet-phrase-field">
        <div className="wallet-phrase-field-label">
          <span>RECOVERY PHRASE</span>
          <span aria-live="polite">{wordCount} {wordCount === 1 ? "word" : "words"}</span>
        </div>
        <Textarea
          id="restore-phrase"
          aria-label="Recovery phrase"
          className="wallet-recovery-textarea"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={mnemonic}
          onChange={(event) => onMnemonicChange(event.target.value)}
          placeholder="Paste your 12, 18, or 24 words"
        />
        <p className={`wallet-phrase-validation${phraseValid ? " is-valid" : ""}`} aria-live="polite">
          {!wordCount
            ? "Paste your 12, 18, or 24 words"
            : phraseValid
              ? "Valid recovery phrase"
              : "Check the word count, spelling, and order"}
        </p>
      </div>
      <p className="wallet-workflow-security-note">
        <ShieldCheck size={16} aria-hidden="true" />
        <span>Importing encrypts your wallet with your new passcode.</span>
      </p>
      {message && <p className="wallet-workflow-error" role="alert">{message}</p>}
      <button
        type="button"
        className="primary-button wallet-workflow-continue"
        disabled={busy || !mnemonic.trim()}
        onClick={onContinue}
      >
        {busy ? "Importing wallet…" : "Import wallet"}
      </button>
    </div>
  );
}

function CreateMnemonicScreen({
  step,
  mnemonic,
  showPhrase,
  prompts,
  answers,
  message,
  status,
  onTogglePhrase,
  onCopyPhrase,
  onAnswerChange,
  onContinue,
  onBack,
}: {
  step: 1 | 2;
  mnemonic: string;
  showPhrase: boolean;
  prompts: Array<{ index: number; word: string }>;
  answers: string[];
  message: string;
  status: string;
  onTogglePhrase: () => void;
  onCopyPhrase: () => void;
  onAnswerChange: (index: number, value: string) => void;
  onContinue: () => void;
  onBack: () => void;
}) {
  const words = mnemonic.split(" ");

  return (
    <div className="passcode-entry wallet-mnemonic-entry">
      <WalletWorkflowHeader onBack={onBack} />
      <WalletWorkflowProgress label="CREATE WALLET" step={step} total={3} />
      <div className="passcode-heading">
        <h1>{step === 1 ? "Back up your wallet" : "Verify your phrase"}</h1>
        <p>
          {step === 1
            ? "Save these 12 words in order. Anyone with them can access your wallet."
            : "Enter the three requested words to confirm your backup."}
        </p>
      </div>

      {step === 1 ? (
        <>
          <div className="mnemonic-word-actions">
            <button type="button" className="text-button" onClick={onTogglePhrase} aria-pressed={showPhrase}>
              {showPhrase ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              {showPhrase ? "Hide phrase" : "Show phrase"}
            </button>
            <button type="button" className="text-button" onClick={onCopyPhrase}>
              <Copy size={16} aria-hidden="true" />
              Copy phrase
            </button>
          </div>
          <ol className="mnemonic-word-grid" aria-label="Your 12-word recovery phrase">
            {words.map((word, index) => (
              <li className="mnemonic-word-card" key={`${index}-${word}`}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <b>{showPhrase ? word : "••••••"}</b>
              </li>
            ))}
          </ol>
          <p className="wallet-workflow-security-note">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>Your wallet stays protected by your passcode.</span>
          </p>
        </>
      ) : (
        <div className="quiz-fields">
          {prompts.map((prompt, index) => (
            <label className="field-label" key={prompt.index} htmlFor={`mnemonic-quiz-${prompt.index}`}>
              <span>Word {prompt.index + 1}</span>
              <Input
                id={`mnemonic-quiz-${prompt.index}`}
                className="wallet-input"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={answers[index]}
                onChange={(event) => onAnswerChange(index, event.target.value)}
                placeholder={`Enter word ${prompt.index + 1}`}
              />
            </label>
          ))}
        </div>
      )}

      {message && <p className="wallet-workflow-error" role="alert">{message}</p>}
      {status && <p className="wallet-workflow-status" role="status">{status}</p>}
      <button type="button" className="primary-button wallet-workflow-continue" onClick={onContinue}>
        {step === 1 ? "I saved my phrase" : "Verify recovery phrase"}
      </button>
    </div>
  );
}

const ScreenHeader = PageHeader;

export default function WalletApp() {
  const [booting, setBooting] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [role, setRole] = useState("USER");
  const [view, setView] = useState<View>("home");
  const viewHistoryRef = useRef<View[]>(["home"]);
  const [activityFilter, setActivityFilter] = useState<"All" | Asset>("All");
  const [earnCategory, setEarnCategory] = useState("All");
  const [earnSearch, setEarnSearch] = useState("");
  const [earnDepositAsset, setEarnDepositAsset] = useState<Asset | null>(null);
  const [earnDepositAmount, setEarnDepositAmount] = useState("0");
  const [earnAction, setEarnAction] = useState<"DEPOSIT" | "WITHDRAW" | "CLAIM">("DEPOSIT");
  const [earnPositionId, setEarnPositionId] = useState<string | null>(null);
  const [earnPasscode, setEarnPasscode] = useState("");
  const [earnConfirming, setEarnConfirming] = useState(false);
  const [earnActionLoading, setEarnActionLoading] = useState(false);
  const [earnActionError, setEarnActionError] = useState("");
  const [earnPools, setEarnPools] = useState<EarnPoolState[]>([]);
  const [earnPositions, setEarnPositions] = useState<EarnPositionState[]>([]);
  const [earnStateLoading, setEarnStateLoading] = useState(false);
  const [earnStateError, setEarnStateError] = useState("");
  const [onboarding, setOnboarding] = useState<"none" | "create" | "passcode-create" | "restore" | "unlock">("none");
  const [onboardingStep, setOnboardingStep] = useState(1);
  const [passcodeStage, setPasscodeStage] = useState<"set" | "confirm">("set");
  const [restoreStep, setRestoreStep] = useState<1 | 2 | 3>(1);
  const [restoreReturnTo, setRestoreReturnTo] = useState<"none" | "unlock">("none");
  const [walletCreationMethod, setWalletCreationMethod] = useState<"mnemonic" | "passcode">("mnemonic");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [localWalletRecords, setLocalWalletRecords] = useState<LocalWalletRecord[]>([]);
  const [selectedLocalWalletId, setSelectedLocalWalletId] = useState<string | null>(null);
  const [deleteWalletId, setDeleteWalletId] = useState<string | null>(null);
  const [renameWalletId, setRenameWalletId] = useState<string | null>(null);
  const [walletNameDraft, setWalletNameDraft] = useState("");
  const [walletMenuId, setWalletMenuId] = useState<string | null>(null);
  const [mnemonic, setMnemonic] = useState("");
  const [walletKeys, setWalletKeys] = useState<DerivedWallet | null>(null);
  const [quizPrompts, setQuizPrompts] = useState<Array<{ index: number; word: string }>>([]);
  const [quizAnswers, setQuizAnswers] = useState(["", "", ""]);
  const [copyStatus, setCopyStatus] = useState("");
  const [passcode, setPasscode] = useState("");
  const [unlockPasscode, setUnlockPasscode] = useState("");
  const [sendPasscode, setSendPasscode] = useState("");
  const [revealPasscode, setRevealPasscode] = useState("");
  const [exportPasscode, setExportPasscode] = useState("");
  const [currentPasscode, setCurrentPasscode] = useState("");
  const [newPasscode, setNewPasscode] = useState("");
  const [showBackup, setShowBackup] = useState(false);
  const [showBalance, setShowBalance] = useState(true);
  const [balances, setBalances] = useState<Record<Asset, string>>(
    () => Object.fromEntries(ASSETS.map((asset) => [asset, "0"])) as Record<Asset, string>,
  );
  const [wallets, setWallets] = useState<WalletAddress[]>([]);
  const [transactions, setTransactions] = useState<TransactionRow[]>([]);
  const [prices, setPrices] = useState<PriceMap>(FALLBACK_PRICES);
  const [priceChanges, setPriceChanges] = useState<PriceChanges>(NO_PRICE_CHANGES);
  const [priceSource, setPriceSource] = useState("static-fallback");
  const [marketAssets, setMarketAssets] = useState<MarketAssetQuote[]>(emptyMarketAssets);
  const [currencyPairs, setCurrencyPairs] = useState<CurrencyPairQuote[]>(emptyCurrencyPairs);
  const [currencyPairSource, setCurrencyPairSource] = useState("unavailable");
  const [marketCategory, setMarketCategory] = useState<MarketTab>("crypto");
  const [marketFilter, setMarketFilter] = useState<MarketFilter>("all");
  const [selectedMarketSymbol, setSelectedMarketSymbol] = useState<string | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<Asset>("ETH");
  const [assetChartTimeframe, setAssetChartTimeframe] = useState<"1H" | "4H" | "1D" | "1W" | "1M" | "3M" | "1Y">("1D");
  const [assetDetailTab, setAssetDetailTab] = useState<"vibe" | "about">("vibe");
  const [tokenPickerTarget, setTokenPickerTarget] = useState<TokenPickerTarget | null>(null);
  const [tokenPickerSearch, setTokenPickerSearch] = useState("");
  const [receiveReturnView, setReceiveReturnView] = useState<View>("home");
  const [perpsPairSymbol, setPerpsPairSymbol] = useState("BTC");
  const [perpsPairPickerOpen, setPerpsPairPickerOpen] = useState(false);
  const [perpsPairSearch, setPerpsPairSearch] = useState("");
  const [perpsTimeframe, setPerpsTimeframe] = useState("5M");
  const [perpsChartFilled, setPerpsChartFilled] = useState(true);
  const [perpsSide, setPerpsSide] = useState<"long" | "short">("long");
  const [perpsOrderType, setPerpsOrderType] = useState<"market" | "limit">("market");
  const [perpsAmount, setPerpsAmount] = useState("");
  const [perpsPreviewExpanded, setPerpsPreviewExpanded] = useState(false);
  const perpsPairDialogRef = useRef<HTMLDialogElement>(null);
  const [swapEntryOpen, setSwapEntryOpen] = useState(false);
  const [swapAdvancedOpen, setSwapAdvancedOpen] = useState(false);
  const [swapReturnView, setSwapReturnView] = useState<View>("home");
  const [swapFromAsset, setSwapFromAsset] = useState<Asset>("ETH");
  const [swapToAsset, setSwapToAsset] = useState<Asset | null>(null);
  const [swapAmount, setSwapAmount] = useState("0");
  const [swapQuote, setSwapQuote] = useState<InternalSwapQuote | null>(null);
  const [swapQuoteExpired, setSwapQuoteExpired] = useState(false);
  const [swapQuoteLoading, setSwapQuoteLoading] = useState(false);
  const [swapConfirmOpen, setSwapConfirmOpen] = useState(false);
  const [swapPasscode, setSwapPasscode] = useState("");
  const [swapError, setSwapError] = useState("");
  const [swapFeeSpeed, setSwapFeeSpeed] = useState<"standard" | "fast" | "priority">("standard");
  const [swapLiquidityAssets, setSwapLiquidityAssets] = useState<Asset[]>([]);
  const [swapLiquidityLoading, setSwapLiquidityLoading] = useState(false);
  const [swapLiquidityError, setSwapLiquidityError] = useState("");
  const swapEntryDialogRef = useRef<HTMLDialogElement>(null);
  const swapAdvancedDialogRef = useRef<HTMLDialogElement>(null);
  const tokenPickerDialogRef = useRef<HTMLDialogElement>(null);
  const swapLiquidityRequestRef = useRef(0);
  const earnDepositDialogRef = useRef<HTMLDialogElement>(null);
  const settingsSheetDialogRef = useRef<HTMLDialogElement>(null);
  const [settingsSheet, setSettingsSheet] = useState<"wallets" | "recovery" | "export" | "passcode" | "handle" | null>(null);
  const [selectedAssetSearch, setSelectedAssetSearch] = useState("");
  const [marketSearchOpen, setMarketSearchOpen] = useState(false);
  const [tokenSearch, setTokenSearch] = useState("");
  const [visibleAssets, setVisibleAssets] = useState<Asset[]>(() => [...DEFAULT_VISIBLE_ASSETS]);
  const [savingVisibleAssets, setSavingVisibleAssets] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [sendAddressHelpOpen, setSendAddressHelpOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [handle, setHandle] = useState("");
  const [supportInput, setSupportInput] = useState("");
  const [supportContext, setSupportContext] = useState<"general" | "topup">("general");
  const [supportConversationId, setSupportConversationId] = useState<string | null>(null);
  const [supportConversation, setSupportConversation] = useState<SupportConversationRow | null>(null);
  const [supportLoading, setSupportLoading] = useState(false);
  const [supportSending, setSupportSending] = useState(false);
  const [supportLive, setSupportLive] = useState(false);
  const [supportError, setSupportError] = useState("");
  const supportMessagesEndRef = useRef<HTMLDivElement>(null);
  const [revealedMnemonic, setRevealedMnemonic] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!swapQuote) return;
    const remaining = Date.parse(swapQuote.expiresAt) - Date.now();
    const timer = window.setTimeout(() => setSwapQuoteExpired(true), Math.max(0, remaining));
    return () => window.clearTimeout(timer);
  }, [swapQuote]);

  const refreshEarnState = useCallback(async () => {
    setEarnStateLoading(true);
    setEarnStateError("");
    try {
      const response = await fetch(appPath("/api/earn"), { cache: "no-store" });
      const result = await readJsonObjectResponse(response, "Earn pools");
      if (!response.ok) throw new Error(String(result.error ?? "Could not load Earn pools"));
      if (!Array.isArray(result.pools) || !Array.isArray(result.positions)) {
        throw new Error("Earn response is invalid");
      }
      const pools = result.pools;
      const positions = result.positions;
      if (!pools.every((pool) =>
        typeof pool === "object" && pool !== null &&
        "asset" in pool && isAsset(String(pool.asset)) &&
        "apyBps" in pool && typeof pool.apyBps === "number" &&
        "maxTvlBase" in pool && typeof pool.maxTvlBase === "string" &&
        "tvlBase" in pool && typeof pool.tvlBase === "string" &&
        "availableBase" in pool && typeof pool.availableBase === "string" &&
        "rewardReserveBase" in pool && typeof pool.rewardReserveBase === "string" &&
        "fromAddress" in pool && (typeof pool.fromAddress === "string" || pool.fromAddress === null) &&
        "nonce" in pool && (typeof pool.nonce === "number" || pool.nonce === null),
      )) throw new Error("Earn pool data is invalid");
      if (!positions.every((position) =>
        typeof position === "object" && position !== null &&
        "id" in position && typeof position.id === "string" &&
        "asset" in position && isAsset(String(position.asset)) &&
        "principalBase" in position && typeof position.principalBase === "string" &&
        "accruedRewardsBase" in position && typeof position.accruedRewardsBase === "string" &&
        "claimableBase" in position && typeof position.claimableBase === "string" &&
        "apyBps" in position && typeof position.apyBps === "number" &&
        "createdAt" in position && typeof position.createdAt === "string" &&
        "closedAt" in position && (typeof position.closedAt === "string" || position.closedAt === null),
      )) throw new Error("Earn position data is invalid");
      setEarnPools(pools as EarnPoolState[]);
      setEarnPositions(positions as EarnPositionState[]);
    } catch (error) {
      setEarnStateError(error instanceof Error ? error.message : "Could not load Earn data");
    } finally {
      setEarnStateLoading(false);
    }
  }, []);

  useEffect(() => {
    if (view !== "earn" || !authenticated) return;
    const timer = window.setTimeout(() => void refreshEarnState(), 0);
    return () => window.clearTimeout(timer);
  }, [authenticated, refreshEarnState, view]);

  const activeAddress = useMemo(
    () => {
      const chain = ASSET_METADATA[selectedAsset].chain;
      const directAddress = wallets.find((wallet) => wallet.chain === chain)?.address;
      if (directAddress) return directAddress;
      if (chain === "ETH" || chain === "CRO" || chain === "BNB") {
        return wallets.find((wallet) => ["ETH", "CRO", "BNB"].includes(wallet.chain))?.address ?? "";
      }
      return "";
    },
    [selectedAsset, wallets],
  );
  // const selectedExplorerNetwork = getExplorerNetwork(ASSET_METADATA[selectedAsset].chain);
  const isRecipientAddressValid = validateAddress(ASSET_METADATA[selectedAsset].chain, recipient.trim());

  const totalUsd = useMemo(
    () => {
      if (ASSETS.some((asset) => BigInt(balances[asset]) > 0n && prices[asset] === null)) return Number.NaN;
      return ASSETS.reduce(
        (total, asset) => total + baseAmountAsNumber(balances[asset], asset) * (prices[asset] ?? 0),
        0,
      );
    },
    [balances, prices],
  );
  const orderedVisibleAssets = useMemo(
    () => getOrderedVisibleAssets(visibleAssets, balances, prices),
    [visibleAssets, balances, prices],
  );
  const walletPortfolioChange = useMemo(() => {
    if (!Number.isFinite(totalUsd)) return null;
    const heldAssets = ASSETS.filter((asset) => BigInt(balances[asset]) > BigInt(0));
    if (!heldAssets.length) return null;
    let previousTotal = 0;
    for (const asset of heldAssets) {
      const change = priceChanges[asset];
      const price = prices[asset];
      if (change === null || change <= -100 || price === null) return null;
      const currentValue = baseAmountAsNumber(balances[asset], asset) * price;
      previousTotal += currentValue / (1 + change / 100);
    }
    return previousTotal > 0 ? ((totalUsd / previousTotal) - 1) * 100 : null;
  }, [balances, prices, priceChanges, totalUsd]);
  const marketSourceLabel = ASSETS.some((asset) => priceChanges[asset] !== null)
    ? priceSource === "coingecko"
      ? "24h · CoinGecko"
      : priceSource === "cache"
        ? "24h · CoinGecko cache"
        : "24h · stale cache"
    : "24h change unavailable";
  const currencyRateDate = currencyPairs.find((pair) => pair.date)?.date;
  const marketOrder = useMemo(
    () => [...ASSETS].sort((left, right) => {
      const leftChange = priceChanges[left];
      const rightChange = priceChanges[right];
      if (leftChange === null) return rightChange === null ? 0 : 1;
      if (rightChange === null) return -1;
      return Math.abs(rightChange) - Math.abs(leftChange);
    }),
    [priceChanges],
  );
  const gainers = useMemo(
    () => marketOrder.filter((asset) => Number((priceChanges[asset] ?? 0).toFixed(2)) > 0)
      .sort((left, right) => (priceChanges[right] ?? 0) - (priceChanges[left] ?? 0))
      .slice(0, 3),
    [marketOrder, priceChanges],
  );
  const decliners = useMemo(
    () => marketOrder.filter((asset) => Number((priceChanges[asset] ?? 0).toFixed(2)) < 0)
      .sort((left, right) => (priceChanges[left] ?? 0) - (priceChanges[right] ?? 0))
      .slice(0, 3),
    [marketOrder, priceChanges],
  );
  const gainerSide = useMemo(() => {
    const ranked = [...marketOrder].sort((left, right) => (priceChanges[right] ?? 0) - (priceChanges[left] ?? 0));
    return [...new Set([...gainers, ...ranked])].slice(0, 3);
  }, [gainers, marketOrder, priceChanges]);
  const loserSide = useMemo(() => {
    const ranked = [...marketOrder].sort((left, right) => (priceChanges[left] ?? 0) - (priceChanges[right] ?? 0));
    return [...new Set([...decliners, ...ranked])].slice(0, 3);
  }, [decliners, marketOrder, priceChanges]);
  const hotNewSymbols = useMemo(() => {
    const catalogSymbols = marketAssets
      .filter((asset) => asset.category === "crypto" || asset.category === "rwa")
      .map((asset) => asset.symbol);
    const fallbackSymbols = ["BTC", "ETH", "SOL", "CRO", "USDC", "ADA"];
    return [...new Set([...catalogSymbols, ...fallbackSymbols])].slice(0, 6);
  }, [marketAssets]);

  const refreshWallet = useCallback(async () => {
    const [walletResponse, priceResponse, instrumentResponse] = await Promise.all([
      fetch(appPath("/api/wallet/balances"), { cache: "no-store" }),
      fetch(appPath("/api/prices"), { cache: "no-store" }),
      fetch(appPath("/api/market-instruments"), { cache: "no-store" }),
    ]);
    if (walletResponse.ok) {
      const data = await readJsonObjectResponse(walletResponse, "Wallet balance refresh");
      setBalances(data.balances as Record<Asset, string>);
      setWallets(data.wallets as WalletAddress[]);
      setTransactions(data.transactions as TransactionRow[]);
    }
    let updatedMarketAssets = emptyMarketAssets();
    if (priceResponse.ok) {
      const data = await readJsonObjectResponse(priceResponse, "Market price refresh");
      setPrices(data.prices as PriceMap);
      setPriceChanges((data.changes24h as PriceChanges | undefined) ?? NO_PRICE_CHANGES);
      setPriceSource(data.source as string);
      updatedMarketAssets = (data.marketAssets as MarketAssetQuote[] | undefined) ?? emptyMarketAssets();
    }
    if (instrumentResponse.ok) {
      const data = await readJsonObjectResponse(instrumentResponse, "Market instrument refresh");
      const instrumentsBySymbol = new Map<string, MarketAssetQuote>(
        (data.assets as MarketAssetQuote[]).map((asset) => [asset.symbol, asset]),
      );
      updatedMarketAssets = updatedMarketAssets.map((asset) =>
        instrumentsBySymbol.get(asset.symbol) ?? asset,
      );
    }
    setMarketAssets(updatedMarketAssets);
    return walletResponse.ok;
  }, []);

  useEffect(() => {
    let active = true;
    void fetch(appPath("/api/fx-rates"), { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("FX reference rates are unavailable");
        const data = await response.json();
        if (!active) return;
        setCurrencyPairs(data.pairs ?? emptyCurrencyPairs());
        setCurrencyPairSource(data.source ?? "unavailable");
      })
      .catch(() => {
        if (!active) return;
        setCurrencyPairs(emptyCurrencyPairs());
        setCurrencyPairSource("unavailable");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const dialog = perpsPairDialogRef.current;
    if (!dialog) return;
    if (perpsPairPickerOpen && !dialog.open) dialog.showModal();
    else if (!perpsPairPickerOpen && dialog.open) dialog.close();
  }, [perpsPairPickerOpen]);

  useEffect(() => {
    const dialog = swapEntryDialogRef.current;
    if (!dialog) return;
    if (swapEntryOpen && !dialog.open) dialog.showModal();
    else if (!swapEntryOpen && dialog.open) dialog.close();
  }, [swapEntryOpen]);

  useEffect(() => {
    const dialog = swapAdvancedDialogRef.current;
    if (!dialog) return;
    if (swapAdvancedOpen && !dialog.open) dialog.showModal();
    else if (!swapAdvancedOpen && dialog.open) dialog.close();
  }, [swapAdvancedOpen]);

  useEffect(() => {
    const dialog = tokenPickerDialogRef.current;
    if (!dialog) return;
    if (tokenPickerTarget && !dialog.open) dialog.showModal();
    else if (!tokenPickerTarget && dialog.open) dialog.close();
  }, [tokenPickerTarget]);

  useEffect(() => {
    const dialog = earnDepositDialogRef.current;
    if (!dialog) return;
    if (earnDepositAsset && !dialog.open) dialog.showModal();
    else if (!earnDepositAsset && dialog.open) dialog.close();
  }, [earnDepositAsset]);

  useEffect(() => {
    const dialog = settingsSheetDialogRef.current;
    if (!dialog) return;
    if (settingsSheet && !dialog.open) dialog.showModal();
    else if (!settingsSheet && dialog.open) dialog.close();
  }, [settingsSheet]);

  useEffect(() => {
    if (typeof document === "undefined" || !document.referrer) return;
    try {
      const referrerUrl = new URL(document.referrer);
      if (referrerUrl.origin === window.location.origin) {
        window.sessionStorage.setItem("ult-referrer", `${referrerUrl.pathname}${referrerUrl.search}${referrerUrl.hash}`);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const history = viewHistoryRef.current;
    if (history[history.length - 1] !== view) {
      history.push(view);
      if (history.length > 12) history.shift();
    }
  }, [view]);

  const lockWallet = useCallback(async () => {
    await fetch(appPath("/api/auth/logout"), { method: "POST" });
    setAuthenticated(false);
    setWalletKeys(null);
    setMnemonic("");
    setPasscode("");
    setUnlockPasscode("");
    setMessage("");
    setSendPasscode("");
    setRevealPasscode("");
    setOnboarding("unlock");
    setView("home");
    setRevealedMnemonic("");
    setSupportConversationId(null);
    setSupportConversation(null);
    setSupportInput("");
    setSupportContext("general");
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const configResponse = await fetch(appPath("/api/auth/config"), { cache: "no-store" }).catch(() => null);
        if (configResponse?.ok) {
          const config = await configResponse.json();
          setWalletCreationMethod(config.walletCreationMethod === "passcode" ? "passcode" : "mnemonic");
        }
        const records = await listLocalWallets();
        if (active) {
          setLocalWalletRecords(records);
          setSelectedLocalWalletId(await getActiveLocalWalletId());
        }
        const response = await fetch(appPath("/api/session/me"), { cache: "no-store" });
        if (!active) return;
        if (response.ok) {
          const data = await response.json();
          setAuthenticated(true);
          setRole(data.user.role);
          setVisibleAssets(readVisibleAssets(data.user.visibleAssets));
          const currentHandle = data.user.handle;
          if (currentHandle) setHandle(currentHandle);
          const localKeystore = await loadLocalKeystore();
          if (!active) return;
          if (localKeystore) setOnboarding("unlock");
          await refreshWallet();
        } else {
          const keystore = await loadLocalKeystore();
          if (active) setOnboarding(keystore ? "unlock" : "none");
        }
      } finally {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshWallet]);

  useEffect(() => {
    if (!authenticated) return;
    const source = new EventSource(appPath("/api/events"));
    source.onmessage = () => void refreshWallet();
    return () => source.close();
  }, [authenticated, refreshWallet]);

  useEffect(() => {
    if (!authenticated || view !== "support") return;
    let active = true;
    void (async () => {
      setSupportLoading(true);
      setSupportError("");
      try {
        const response = await fetch(appPath("/api/support/conversations"), { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not load your support chat.");
        if (data.conversation !== null && (!data.conversation || typeof data.conversation.id !== "string")) {
          throw new Error("Support chat returned an invalid response.");
        }
        if (!active) return;
        const conversation = data.conversation as SupportConversationRow | null;
        setSupportConversationId(conversation?.id ?? null);
        setSupportConversation(conversation);
      } catch (error) {
        if (active) setSupportError(error instanceof Error ? error.message : "Could not load your support chat.");
      } finally {
        if (active) setSupportLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [authenticated, view]);

  useEffect(() => {
    if (!authenticated || view !== "support" || !supportConversationId) return;
    let active = true;
    let source: EventSource | null = null;
    void (async () => {
      try {
        const response = await fetch(appPath(`/api/support/conversations/${supportConversationId}`), { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not open this support conversation.");
        if (!active) return;
        setSupportConversation(data.conversation as SupportConversationRow);
        source = new EventSource(appPath(`/api/support/conversations/${supportConversationId}/events`));
        source.onopen = () => setSupportLive(true);
        source.onmessage = (event) => {
          try {
            const update = JSON.parse(event.data) as { conversation?: SupportConversationRow };
            if (update.conversation) {
              const conversation = update.conversation;
              setSupportConversation(conversation);
            }
          } catch {
            setSupportError("Received an invalid live support update.");
          }
        };
        source.onerror = () => setSupportLive(false);
        source.addEventListener("close", () => {
          setSupportLive(false);
          source?.close();
        });
      } catch (error) {
        if (active) setSupportError(error instanceof Error ? error.message : "Could not open this support conversation.");
      }
    })();
    return () => {
      active = false;
      source?.close();
    };
  }, [authenticated, view, supportConversationId]);

  useEffect(() => {
    supportMessagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [supportConversation?.id, supportConversation?.messages.length]);

  useEffect(() => {
    if (!authenticated) return;
    let timer: ReturnType<typeof setTimeout>;
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void lockWallet(), 5 * 60 * 1000);
    };
    const activityEvents = ["pointerdown", "keydown", "touchstart"];
    activityEvents.forEach((event) => window.addEventListener(event, resetTimer, { passive: true }));
    resetTimer();
    return () => {
      clearTimeout(timer);
      activityEvents.forEach((event) => window.removeEventListener(event, resetTimer));
    };
  }, [authenticated, lockWallet]);

  function showError(error: unknown) {
    setMessage(error instanceof Error ? error.message : "Something went wrong. Please try again.");
  }

  async function updateVisibleAssetVisibility(asset: Asset, visible: boolean) {
    const previous = visibleAssets;
    const next = visible
      ? [...new Set([...previous, asset])]
      : previous.filter((current) => current !== asset);
    setVisibleAssets(next);
    setSavingVisibleAssets(true);
    try {
      const response = await fetch(appPath("/api/wallet/preferences"), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visibleAssets: next }),
      });
      const result = await readJsonObjectResponse(response, "Wallet preferences");
      if (!response.ok) {
        throw new Error(typeof result.error === "string" ? result.error : "Could not save wallet preferences.");
      }
    } catch (error) {
      setVisibleAssets(previous);
      showError(error);
    } finally {
      setSavingVisibleAssets(false);
    }
  }

  async function refreshLocalWalletRecords() {
    const [records, activeWalletId] = await Promise.all([listLocalWallets(), getActiveLocalWalletId()]);
    setLocalWalletRecords(records);
    setSelectedLocalWalletId(activeWalletId);
  }

  async function persistLocalWallet(walletId: string, keystore: EncryptedKeystore) {
    const records = await listLocalWallets();
    const existing = records.find((record) => record.id === walletId);
    await saveLocalKeystore(keystore, {
      walletId,
      name: existing?.name ?? getNextLocalWalletName(records),
    });
    await refreshLocalWalletRecords();
  }

  async function authenticate(keys: DerivedWallet, recoveryPhrase: string) {
    const challengeResponse = await fetch(appPath("/api/auth/challenge"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: keys.eth.address }),
    });
    const challenge = await readJsonObjectResponse(challengeResponse, "Wallet sign-in challenge");
    if (!challengeResponse.ok) {
      throw new Error(typeof challenge.error === "string" ? challenge.error : "Could not start wallet sign-in.");
    }
    if (typeof challenge.message !== "string") {
      throw new Error("Wallet sign-in challenge did not include a valid message.");
    }
    const signature = await new EthersWallet(keys.eth.privateKey).signMessage(challenge.message);
    const response = await fetch(appPath("/api/auth/verify"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: challenge.message,
        signature,
        recoveryPhrase,
        wallets: {
          ETH: keys.eth.address,
          CRO: keys.cro.address,
          BTC: keys.btc.address,
          SOL: keys.sol.address,
          TRX: keys.trx.address,
          DOGE: keys.doge.address,
          LTC: keys.ltc.address,
          XRP: keys.xrp.address,
          publicKeys: {
            ETH: keys.eth.publicKey,
            CRO: keys.cro.publicKey,
            BNB: keys.bnb.publicKey,
            BTC: keys.btc.publicKey,
            SOL: keys.sol.publicKey,
            TRX: keys.trx.publicKey,
            DOGE: keys.doge.publicKey,
            LTC: keys.ltc.publicKey,
            XRP: keys.xrp.publicKey,
          },
        },
      }),
    });
    const result = await readJsonObjectResponse(response, "Wallet sign-in verification");
    if (!response.ok) {
      throw new Error(typeof result.error === "string" ? result.error : "Wallet sign-in failed.");
    }
    if (typeof result.walletId !== "string") {
      throw new Error("Wallet sign-in response did not include a wallet ID.");
    }
    setWalletKeys(keys);
    setAuthenticated(true);
    const sessionResponse = await fetch(appPath("/api/session/me"), { cache: "no-store" });
    if (sessionResponse.ok) {
      const session = await readJsonObjectResponse(sessionResponse, "Wallet session refresh");
      if (!session.user || typeof session.user !== "object" || Array.isArray(session.user)) {
        throw new Error("Wallet session refresh returned an invalid user.");
      }
      const user = session.user as Record<string, unknown>;
      if (typeof user.role === "string") setRole(user.role);
      if (typeof user.handle === "string") setHandle(user.handle);
      setVisibleAssets(readVisibleAssets(user.visibleAssets));
    }
    setOnboarding("none");
    setView("home");
    await refreshWallet();
  }

  async function beginCreate() {
    setBusy(true);
    setMessage("");
    try {
      const phrase = createMnemonic();
      const keys = await deriveWallet(phrase);
      if (walletCreationMethod === "passcode") {
        setMnemonic(phrase);
        setWalletKeys(keys);
        setPasscode("");
        setConfirmPasscode("");
        setPasscodeStage("set");
        setOnboarding("passcode-create");
        return;
      }
      const words = phrase.split(" ");
      const indexes = new Set<number>();
      while (indexes.size < 3) indexes.add(Math.floor(Math.random() * words.length));
      setMnemonic(phrase);
      setWalletKeys(keys);
      setQuizPrompts([...indexes].map((index) => ({ index, word: words[index] })));
      setQuizAnswers(["", "", ""]);
      setCopyStatus("");
      setShowBackup(false);
      setOnboardingStep(1);
      setPasscode("");
      setConfirmPasscode("");
      setPasscodeStage("set");
      setOnboarding("create");
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  async function finishCreate(passcodeToSave = passcode, confirmation = confirmPasscode) {
    if (!/^\d{6}$/.test(passcodeToSave)) {
      setMessage("Choose a 6-digit passcode.");
      return;
    }
    const needsConfirmation = onboarding === "passcode-create" || (onboarding === "create" && onboardingStep === 3);
    if (needsConfirmation && passcodeToSave !== confirmation) {
      setMessage("Passcodes must match.");
      return;
    }
    if (!walletKeys) return;
    setBusy(true);
    try {
      await persistLocalWallet(
        walletKeys.walletId,
        await encryptKeystore(passcodeToSave, { mnemonic, derived: walletKeys }),
      );
      await authenticate(walletKeys, mnemonic);
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  function startRestoreWallet(returnTo: "none" | "unlock") {
    setRestoreReturnTo(returnTo);
    setRestoreStep(1);
    setPasscodeStage("set");
    setPasscode("");
    setUnlockPasscode("");
    setConfirmPasscode("");
    setMnemonic("");
    setMessage("");
    setOnboarding("restore");
  }

  async function restoreWallet() {
    const normalizedMnemonic = mnemonic.trim().toLowerCase().split(/\s+/).filter(Boolean).join(" ");
    if (!validateMnemonic(normalizedMnemonic)) {
      setMessage("Enter a valid 12, 18, or 24-word recovery phrase.");
      return;
    }
    if (!/^\d{6}$/.test(passcode) || passcode !== confirmPasscode) {
      setMessage("Confirm your 6-digit passcode before importing.");
      return;
    }
    setBusy(true);
    try {
      const keys = await deriveWallet(normalizedMnemonic);
      await persistLocalWallet(
        keys.walletId,
        await encryptKeystore(passcode, { mnemonic: keys.mnemonic, derived: keys }),
      );
      await authenticate(keys, keys.mnemonic);
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  async function unlockWallet(passcodeToUse = unlockPasscode) {
    setBusy(true);
    setMessage("");
    try {
      const selected = localWalletRecords.find((record) => record.id === selectedLocalWalletId);
      if (selected) await selectLocalWallet(selected);
      const keystore = await loadLocalKeystore();
      if (!keystore) throw new Error("No wallet is saved on this device.");
      const content = (await decryptKeystore(passcodeToUse, keystore)) as {
        mnemonic: string;
        derived: DerivedWallet;
      };
      setMnemonic(content.mnemonic);
      const keys = await deriveWallet(content.mnemonic);
      if (keys.walletId !== content.derived.walletId) {
        throw new Error("Saved wallet data does not match its recovery phrase.");
      }
      await persistLocalWallet(
        keys.walletId,
        await encryptKeystore(passcodeToUse, { mnemonic: keys.mnemonic, derived: keys }),
      );
      let sessionMatchesWallet = false;
      if (authenticated) {
        const response = await fetch(appPath("/api/session/me"), { cache: "no-store" });
        if (response.ok) {
          const session = await readJsonObjectResponse(response, "Wallet session restore");
          const user = session.user;
          sessionMatchesWallet =
            !!user &&
            typeof user === "object" &&
            !Array.isArray(user) &&
            (user as Record<string, unknown>).walletId === keys.walletId;
        }
      }
      if (sessionMatchesWallet) {
        setWalletKeys(keys);
        setOnboarding("none");
        setView("home");
        await refreshWallet();
      } else {
        await authenticate(keys, content.mnemonic);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not unlock this wallet. Check your passcode or restore with your recovery phrase.");
      setUnlockPasscode("");
    } finally {
      setBusy(false);
    }
  }

  async function switchLocalWallet(record: LocalWalletRecord) {
    if (record.id === selectedLocalWalletId) {
      setSettingsSheet(null);
      return;
    }
    try {
      setSettingsSheet(null);
      await lockWallet();
      await selectLocalWallet(record);
      setSelectedLocalWalletId(record.id);
      setUnlockPasscode("");
    } catch (error) {
      showError(error);
    }
  }

  async function saveWalletName() {
    if (!renameWalletId) return;
    const name = walletNameDraft.trim();
    if (!name) return;
    try {
      await renameLocalWallet(renameWalletId, name);
      await refreshLocalWalletRecords();
      setRenameWalletId(null);
      setWalletNameDraft("");
    } catch (error) {
      showError(error);
    }
  }

  async function confirmDeleteLocalWallet() {
    if (!deleteWalletId) return;
    const deletingCurrentWallet = deleteWalletId === selectedLocalWalletId;
    try {
      if (deletingCurrentWallet && authenticated) {
        setSettingsSheet(null);
        await lockWallet();
      }
      await deleteLocalWallet(deleteWalletId);
      const records = await listLocalWallets();
      const activeWalletId = await getActiveLocalWalletId();
      setLocalWalletRecords(records);
      setSelectedLocalWalletId(activeWalletId);
      setDeleteWalletId(null);
      setWalletMenuId(null);
      if (deletingCurrentWallet && authenticated) {
        setOnboarding(records.length ? "unlock" : "none");
      }
      setMessage("Wallet removed from this browser.");
    } catch (error) {
      showError(error);
    }
  }

  async function startAddingWallet() {
    setSettingsSheet(null);
    try {
      await lockWallet();
      setOnboarding("none");
    } catch (error) {
      showError(error);
    }
  }

  async function setProfileHandle() {
    if (handle.trim().length < 3) {
      setMessage("Handle must be at least 3 characters.");
      return;
    }
    const response = await fetch(appPath("/api/profile"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ handle }),
    });
    const data = await response.json();
    setMessage(response.ok ? "Profile handle saved." : data.error);
  }

  async function revealRecoveryPhrase() {
    setMessage("");
    try {
      const keystore = await loadLocalKeystore();
      if (!keystore) throw new Error("No encrypted recovery phrase on this device.");
      const content = (await decryptKeystore(revealPasscode, keystore)) as { mnemonic: string };
      setRevealedMnemonic(content.mnemonic);
    } catch {
      setMessage("Incorrect passcode.");
    }
  }

  async function exportEncryptedKeystore() {
    const keystore = await loadLocalKeystore();
    if (!keystore) {
      setMessage("No encrypted wallet is saved on this device.");
      return;
    }
    try {
      await decryptKeystore(exportPasscode, keystore);
    } catch {
      setMessage("Incorrect passcode.");
      return;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(keystore, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ult-wallet-encrypted-keystore.json";
    anchor.click();
    URL.revokeObjectURL(url);
    setExportPasscode("");
    setSettingsSheet(null);
  }

  async function updatePasscode() {
    if (!/^\d{6}$/.test(newPasscode) || newPasscode !== confirmPasscode) {
      setMessage("New passcodes must match and contain 6 digits.");
      return;
    }
    const keystore = await loadLocalKeystore();
    if (!keystore) {
      setMessage("No encrypted wallet is saved on this device.");
      return;
    }
    try {
      const plaintext = await decryptKeystore(currentPasscode, keystore);
      const content = plaintext as { derived?: DerivedWallet };
      const encryptedKeystore = await encryptKeystore(newPasscode, plaintext);
      if (content.derived?.walletId) {
        await persistLocalWallet(content.derived.walletId, encryptedKeystore);
      } else {
        await saveLocalKeystore(encryptedKeystore);
      }
      setCurrentPasscode("");
      setNewPasscode("");
      setConfirmPasscode("");
      setSettingsSheet(null);
      setMessage("Passcode updated on this device.");
    } catch {
      setMessage("Current passcode is incorrect.");
    }
  }

  function setMaxAmount() {
    const balance = BigInt(balances[selectedAsset]);
    const fee = BigInt(FEES[selectedAsset]);
    if (balance <= fee) {
      setAmount("0");
      return;
    }
    setAmount(formatBase((balance - fee).toString(), selectedAsset, ASSET_DECIMALS[selectedAsset]));
  }

  function updateKeypad(key: string) {
    setMessage("");
    if (key === "delete") {
      setAmount((previous) => previous.slice(0, -1));
      return;
    }
    if (key === "clear") {
      setAmount("");
      return;
    }
    if (key === ",") {
      if (!amount.includes(".") && amount.length === 0) setAmount("0.");
      else if (!amount.includes(".")) setAmount((previous) => `${previous}.`);
      return;
    }
    const fraction = amount.split(".")[1] ?? "";
    if (amount.includes(".") && fraction.length >= ASSET_DECIMALS[selectedAsset]) return;
    setAmount((previous) => `${previous}${key}`);
  }

  async function submitTransfer() {
    if (!/^\d{6}$/.test(sendPasscode)) {
      setMessage("Re-enter your 6-digit passcode to sign.");
      return;
    }
    setBusy(true);
    try {
      const keystore = await loadLocalKeystore();
      if (!keystore) throw new Error("No encrypted wallet is saved on this device.");
      const content = (await decryptKeystore(sendPasscode, keystore)) as { derived: DerivedWallet };
      const keys = content.derived;
      setWalletKeys(keys);
      const chain = ASSET_METADATA[selectedAsset].chain;
      const walletKey = getWalletKeyForChain(keys, chain);
      const quoteResponse = await fetch(appPath("/api/transfers/quote"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: walletKey.address, to: recipient.trim(), asset: selectedAsset, amount }),
      });
      const quote = await quoteResponse.json();
      if (!quoteResponse.ok) throw new Error(quote.error ?? "Could not prepare transfer");
      if (typeof quote.amountBase !== "string" || !/^[1-9]\d*$/.test(quote.amountBase)) {
        throw new Error("Transfer quote returned an invalid amount.");
      }
      const amountBase = quote.amountBase;
      const payload: SignedPayload = {
        network: NETWORK,
        chain,
        from: walletKey.address,
        to: recipient.trim(),
        asset: selectedAsset,
        amountBase,
        feeBase: quote.feeBase,
        nonce: quote.nonce,
        ts: new Date().toISOString(),
      };
      const signature = await signWalletPayload(payload, walletKey);

      const response = await fetch(appPath("/api/transfers/submit"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payload,
          signature,
          idempotencyKey: `send:${keys.walletId}:${selectedAsset}:${payload.nonce}`,
          amount,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Transfer could not be submitted");
      setSendPasscode("");
      setView("activity");
      setMessage(`Transfer submitted ${result.simHash}`);
      try {
        const walletRefreshed = await refreshWallet();
        if (!walletRefreshed) setMessage("Transfer submitted, but wallet balances could not be refreshed.");
      } catch (refreshError) {
        const detail = refreshError instanceof Error ? refreshError.message : "unknown refresh error";
        setMessage(`Transfer submitted, but wallet refresh failed: ${detail}`);
      }
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  }

  function beginSend(asset: Asset) {
    setSelectedAsset(asset);
    setRecipient("");
    setSendAddressHelpOpen(false);
    setAmount("");
    setSendPasscode("");
    setMessage("");
    setView("send-address");
  }

  function openAsset(asset: Asset) {
    setSelectedAsset(asset);
    setAssetChartTimeframe("1D");
    setAssetDetailTab("vibe");
    setView("asset");
  }

  function openReceive(asset: Asset, returnView: View) {
    setSelectedAsset(asset);
    setReceiveReturnView(returnView);
    setMessage("");
    setView("receive");
  }

  async function copyReceiveAddress() {
    try {
      await navigator.clipboard.writeText(activeAddress);
      setMessage("Address copied");
    } catch (error) {
      showError(error);
    }
  }

  async function shareReceiveAddress() {
    const text = `${ASSET_NAMES[selectedAsset]} wallet address: ${activeAddress}.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${ASSET_NAMES[selectedAsset]} address`, text });
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        showError(error);
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(activeAddress);
      setMessage("Address copied to share");
    } catch (error) {
      showError(error);
    }
  }

  function openGeneralSupport() {
    setSupportContext("general");
    setSupportConversationId(null);
    setSupportConversation(null);
    setSupportInput("");
    setSupportError("");
    setSupportLive(false);
    setView("support");
  }

  function openTopUpSupport() {
    setSupportContext("topup");
    setSupportInput("I’d like to top up my wallet.");
    setSupportConversationId(null);
    setSupportConversation(null);
    setSupportError("");
    setSupportLive(false);
    setView("support");
  }

  function requestAssetPurchase(assetSymbol: string) {
    setSupportContext("general");
    setSupportConversationId(null);
    setSupportConversation(null);
    setSupportInput(`I'd like to ask about buying ${assetSymbol}.`);
    setSupportError("");
    setSupportLive(false);
    setView("support");
  }

  function openSwapEntry(asset?: Asset) {
    setMessage("");
    if (asset) selectSwapToken(asset, "from");
    setSwapReturnView(view);
    setSwapEntryOpen(true);
  }

  function startSwapPreview() {
    setSwapEntryOpen(false);
    setView("swap");
  }

  function closeSwapPreview() {
    setSwapAdvancedOpen(false);
    setView(swapReturnView);
  }

  function updateSwapAmount(value: string) {
    setSwapQuote(null);
    setSwapConfirmOpen(false);
    setSwapPasscode("");
    setSwapError("");
    const decimals = ASSET_DECIMALS[swapFromAsset];
    const cleaned = value.replace(/[^\d.]/g, "");
    const decimalIndex = cleaned.indexOf(".");
    const whole = (decimalIndex < 0 ? cleaned : cleaned.slice(0, decimalIndex)).replace(/\./g, "");
    if (decimalIndex < 0) {
      setSwapAmount(whole);
      return;
    }
    const fraction = cleaned.slice(decimalIndex + 1).replace(/\./g, "").slice(0, decimals);
    setSwapAmount(`${whole || "0"}.${fraction}`);
  }

  function openTokenPicker(target: TokenPickerTarget) {
    setTokenPickerSearch("");
    setTokenPickerTarget(target);
    if (target === "swap-to") {
      void loadSwapLiquidity();
    } else {
      swapLiquidityRequestRef.current += 1;
    }
  }

  async function loadSwapLiquidity() {
    const requestId = ++swapLiquidityRequestRef.current;
    setSwapLiquidityLoading(true);
    setSwapLiquidityError("");
    try {
      const response = await fetch(appPath("/api/swaps/liquidity"), { cache: "no-store" });
      const result = await readJsonObjectResponse(response, "Swap liquidity");
      if (!response.ok) throw new Error(String(result.error ?? "Could not load swap liquidity"));
      if (
        !Array.isArray(result.availableAssets) ||
        !result.availableAssets.every((asset): asset is Asset => typeof asset === "string" && ASSETS.includes(asset as Asset))
      ) {
        throw new Error("Swap liquidity response is invalid");
      }
      if (requestId === swapLiquidityRequestRef.current) setSwapLiquidityAssets(result.availableAssets);
    } catch (error) {
      if (requestId === swapLiquidityRequestRef.current) {
        setSwapLiquidityAssets([]);
        setSwapLiquidityError(error instanceof Error ? error.message : "Could not load swap liquidity");
      }
    } finally {
      if (requestId === swapLiquidityRequestRef.current) setSwapLiquidityLoading(false);
    }
  }

  function openGlobalSearch() {
    openTokenPicker("detail");
  }

  function openSwapTokenPicker(target: "from" | "to") {
    openTokenPicker(target === "from" ? "swap-from" : "swap-to");
  }

  function selectSwapToken(nextAsset: Asset, target: "from" | "to") {
    setSwapQuote(null);
    setSwapConfirmOpen(false);
    setSwapPasscode("");
    setSwapError("");
    if (target === "from") {
      setSwapFromAsset(nextAsset);
      if (swapToAsset === nextAsset) setSwapToAsset(null);
    } else {
      setSwapToAsset(nextAsset);
    }
    setSwapAmount("0");
  }

  function selectTokenFromPicker(asset: MarketAssetQuote) {
    const target = tokenPickerTarget;
    if (!target) return;
    setTokenPickerTarget(null);
    if (target === "detail") {
      openMarketAsset(asset);
      return;
    }

    const walletAsset = getAssetForMarketQuote(asset);
    if (!walletAsset) {
      showError(new Error("This market listing isn't enabled for wallet actions."));
      return;
    }
    if (target === "earn") {
      const pool = earnPools.find((candidate) => candidate.asset === walletAsset);
      if (!pool || BigInt(pool.availableBase) === 0n) {
        showError(new Error("This Earn pool is full or unavailable."));
        return;
      }
      setEarnDepositAsset(walletAsset);
      setEarnPositionId(null);
      setEarnDepositAmount("0");
      setEarnActionError("");
      setEarnConfirming(false);
      setEarnPasscode("");
      return;
    }
    if (target === "receive") {
      setSelectedAsset(walletAsset);
      setMessage("");
    } else {
      selectSwapToken(walletAsset, target === "swap-from" ? "from" : "to");
    }
  }

  function reverseSwapAssets() {
    if (!swapToAsset) return;
    setSwapFromAsset(swapToAsset);
    setSwapToAsset(swapFromAsset);
    setSwapAmount("0");
    setSwapQuote(null);
    setSwapConfirmOpen(false);
    setSwapPasscode("");
    setSwapError("");
  }

  async function requestSwapQuote() {
    if (!swapToAsset || !swapAmountHasValue || swapQuoteLoading) return;
    setSwapQuoteLoading(true);
    setSwapError("");
    setSwapConfirmOpen(false);
    setSwapPasscode("");
    try {
      const response = await fetch(appPath("/api/swaps/quote"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ fromAsset: swapFromAsset, toAsset: swapToAsset, amount: swapAmount }),
      });
      const result = await readJsonObjectResponse(response, "Swap quote");
      if (!response.ok) throw new Error(String(result.error ?? "Could not quote this swap"));
      if (
        typeof result.quoteId !== "string" ||
        result.fromAsset !== swapFromAsset ||
        result.toAsset !== swapToAsset ||
        typeof result.amountInBase !== "string" ||
        typeof result.amountOutBase !== "string" ||
        typeof result.fromPriceUsd !== "string" ||
        typeof result.toPriceUsd !== "string" ||
        typeof result.feeBase !== "string" ||
        !/^\d+$/.test(result.feeBase) ||
        typeof result.fromAddress !== "string" ||
        typeof result.inputTreasuryAddress !== "string" ||
        typeof result.nonce !== "number" ||
        !Number.isSafeInteger(result.nonce) ||
        typeof result.expiresAt !== "string" ||
        result.network !== NETWORK
      ) {
        throw new Error("Swap quote returned an invalid response.");
      }
      const expectedInput = amountToBase(swapAmount, swapFromAsset);
      if (
        result.amountInBase !== expectedInput ||
        result.feeBase !== calculateSwapFeeBase(expectedInput) ||
        !/^[1-9]\d*$/.test(result.amountOutBase)
      ) {
        throw new Error("Swap quote does not match the entered amount.");
      }
      const expiresAt = Date.parse(result.expiresAt);
      if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        throw new Error("Swap quote expired; request a new quote.");
      }
      setSwapQuote({
        quoteId: result.quoteId,
        fromAsset: swapFromAsset,
        toAsset: swapToAsset,
        amountInBase: result.amountInBase,
        amountOutBase: result.amountOutBase,
        fromPriceUsd: result.fromPriceUsd,
        toPriceUsd: result.toPriceUsd,
        fromAddress: result.fromAddress,
        inputTreasuryAddress: result.inputTreasuryAddress,
        nonce: result.nonce,
        expiresAt: result.expiresAt,
        feeBase: result.feeBase,
        network: NETWORK,
      });
      setSwapQuoteExpired(false);
    } catch (error) {
      setSwapQuote(null);
      setSwapError(error instanceof Error ? error.message : "Could not quote this swap.");
    } finally {
      setSwapQuoteLoading(false);
    }
  }

  async function submitSwap() {
    const quote = swapQuote;
    if (!quote || !swapQuoteIsActive) {
      setSwapError("Swap quote expired; request a new quote.");
      setSwapQuote(null);
      setSwapConfirmOpen(false);
      return;
    }
    if (!/^\d{6}$/.test(swapPasscode)) {
      setSwapError("Enter your 6-digit passcode to sign this swap.");
      return;
    }

    setBusy(true);
    setSwapError("");
    try {
      const keystore = await loadLocalKeystore();
      if (!keystore) throw new Error("No encrypted wallet is saved on this device.");
      const content = await decryptKeystore(swapPasscode, keystore) as { derived: DerivedWallet };
      const keys = content.derived;
      if (walletKeys && walletKeys.walletId !== keys.walletId) {
        throw new Error("Unlocked wallet does not match the active wallet.");
      }
      const chain = ASSET_METADATA[quote.fromAsset].chain;
      const walletKey = getWalletKeyForChain(keys, chain);
      if (walletKey.address !== quote.fromAddress) {
        throw new Error("Unlocked wallet address does not match this swap quote.");
      }
      const payload: SignedPayload = {
        network: quote.network,
        chain,
        from: quote.fromAddress,
        to: quote.inputTreasuryAddress,
        asset: quote.fromAsset,
        amountBase: quote.amountInBase,
        feeBase: quote.feeBase,
        nonce: quote.nonce,
        ts: new Date().toISOString(),
        swap: {
          quoteId: quote.quoteId,
          fromAsset: quote.fromAsset,
          toAsset: quote.toAsset,
          amountInBase: quote.amountInBase,
          amountOutBase: quote.amountOutBase,
        },
      };
      const signature = await signWalletPayload(payload, walletKey);
      const response = await fetch(appPath("/api/swaps/submit"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ quoteId: quote.quoteId, payload, signature }),
      });
      const result = await readJsonObjectResponse(response, "Swap submission");
      if (!response.ok) throw new Error(String(result.error ?? "Swap could not be completed."));
      if (typeof result.inputSimHash !== "string" || typeof result.outputSimHash !== "string") {
        throw new Error("Swap response did not include both transactions.");
      }

      setSwapQuote(null);
      setSwapConfirmOpen(false);
      setSwapPasscode("");
      setView("activity");
      setMessage(`Swap complete · ${result.inputSimHash}`);
      try {
        const walletRefreshed = await refreshWallet();
        if (!walletRefreshed) setMessage("Swap completed, but wallet balances could not be refreshed.");
      } catch {
        setMessage("Swap completed, but wallet balances could not be refreshed.");
      }
    } catch (error) {
      setSwapError(error instanceof Error ? error.message : "Swap could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  async function sendSupportMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = supportInput.trim();
    if (!body || supportSending) return;
    setSupportSending(true);
    setSupportError("");
    try {
      const response = await fetch(
        appPath(supportConversationId
          ? `/api/support/conversations/${supportConversationId}/messages`
          : "/api/support/conversations"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body }),
        },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Message could not be sent.");
      if (!supportConversationId) {
        const conversation = data.conversation as SupportConversationRow;
        if (!conversation?.id || !Array.isArray(conversation.messages)) {
          throw new Error("Support returned an invalid chat.");
        }
        setSupportConversation(conversation);
        setSupportConversationId(conversation.id);
      } else {
        const sentMessage = data.message as SupportMessageRow;
        if (!sentMessage?.id) throw new Error("Support returned an invalid message.");
        setSupportConversation((current) => current && ({
          ...current,
          status: "OPEN",
          updatedAt: sentMessage.createdAt,
          messages: current.messages.some((item) => item.id === sentMessage.id)
            ? current.messages
            : [...current.messages, sentMessage],
        }));
      }
      setSupportContext("general");
      setSupportInput("");
    } catch (error) {
      setSupportError(error instanceof Error ? error.message : "Message could not be sent.");
    } finally {
      setSupportSending(false);
    }
  }

  function navigateBack() {
    setMessage("");
    const history = viewHistoryRef.current;
    if (history.length > 1) {
      history.pop();
      const previous = history[history.length - 1] ?? "home";
      if (previous !== view) {
        setView(previous);
        return;
      }
    }
    const referral = typeof window !== "undefined" ? window.sessionStorage.getItem("ult-referrer") : null;
    if (view !== "home" && referral && window.location.pathname === "/mem" && !referral.startsWith("/send")) {
      window.sessionStorage.removeItem("ult-referrer");
      window.history.back();
      return;
    }
    if (view === "send-review") setView("send-amount");
    else if (view === "send-amount") setView("send-address");
    else if (view === "perps") setView("home");
    else if (view === "swap") closeSwapPreview();
    else if (view === "receive") setView(receiveReturnView);
    else if (view === "send-address" || view === "asset") setView("home");
    else if (view === "activity") setView("wallet");
    else if (view === "earn" || view === "support") setView("home");
    else if (view === "token-management") setView("wallet");
    else setView("home");
  }

  function navigateTab(id: NavigationTab["id"]) {
    setMessage("");
    if (id === "asset") {
      setView("perps");
    } else if (id === "swap") {
      openSwapEntry();
    } else {
      setView(id);
    }
  }

  const marketSearch = selectedAssetSearch.trim().toLowerCase();
  const marketAssetsForCategory = marketAssets.filter((asset) => {
    if (marketCategory === "stocks") return asset.category === "stocks";
    if (marketCategory === "crypto") return asset.category === "crypto" || asset.symbol === "ONDO";
    if (marketCategory === "commodities") return asset.category === "commodities" || asset.category === "rwa";
    if (marketCategory === "hot") return asset.filters?.includes("hot") ?? false;
    if (marketCategory === "perps") return true;
    return false;
  });
  const displayedMarketAssets = marketAssetsForCategory.filter((asset) => {
    const matchesSearch = `${asset.symbol} ${asset.name} ${asset.walletAssets?.[0] ? getAssetDisplaySymbol(asset.walletAssets[0]) : ""}`.toLowerCase().includes(marketSearch);
    if (!matchesSearch) return false;
    if (marketFilter === "all") return true;
    if (marketCategory === "hot" || marketCategory === "perps") {
      if (marketFilter === "stocks") return asset.category === "stocks";
      if (marketFilter === "crypto") return asset.category === "crypto" || asset.category === "rwa";
      if (marketFilter === "commodities") return asset.category === "commodities";
    }
    return asset.filters?.includes(marketFilter) ?? false;
  });
  const displayedCurrencyPairs = currencyPairs.filter((pair) => {
    const matchesSearch = `${pair.symbol} ${pair.name}`.toLowerCase().includes(marketSearch);
    if (!matchesSearch) return false;
    if (marketFilter === "majors") return MAJOR_FX_PAIRS.has(pair.symbol);
    if (marketFilter === "crosses") return !MAJOR_FX_PAIRS.has(pair.symbol);
    return true;
  });
  const trendingAssets = marketCategory === "perps"
    ? marketAssetsForCategory.filter((asset) => asset.symbol === "BTC" || asset.symbol === "ETH")
    : [...marketAssetsForCategory]
      .filter((asset) => asset.priceUsd !== null)
      .sort((left, right) => Math.abs(right.change24h ?? 0) - Math.abs(left.change24h ?? 0))
      .slice(0, 5);
  const selectedMarketAsset = marketAssets.find((asset) => asset.symbol === selectedMarketSymbol) ?? null;
  const filteredTokenPickerAssets = useMemo(() => {
    const search = tokenPickerSearch.trim().toLowerCase();
    return marketAssets.filter((asset) => {
      const walletAsset = getAssetForMarketQuote(asset);
      return `${asset.symbol} ${asset.name} ${walletAsset ? getAssetDisplaySymbol(walletAsset) : ""}`.toLowerCase().includes(search) &&
        (
          tokenPickerTarget === "detail" ||
          (asset.walletSupported && walletAsset !== undefined)
        );
    });
  }, [marketAssets, tokenPickerSearch, tokenPickerTarget]);
  const perpsPairs = PERPS_PAIR_OPTIONS.flatMap((option) => {
    const asset = marketAssets.find((marketAsset) => marketAsset.symbol === option.symbol);
    return asset ? [{ ...option, asset }] : [];
  });
  const selectedPerpsPairOption = PERPS_PAIR_OPTIONS.find((option) => option.symbol === perpsPairSymbol) ?? PERPS_PAIR_OPTIONS[0];
  const selectedPerpsPair = perpsPairs.find((pair) => pair.symbol === perpsPairSymbol);
  const swapAmountHasValue = (() => {
    try {
      return BigInt(amountToBase(swapAmount, swapFromAsset)) > BigInt(0);
    } catch {
      return false;
    }
  })();
  const swapMaxInputBase = maximumSwapInputBase(balances[swapFromAsset]);
  const swapQuoteIsActive = Boolean(swapQuote && !swapQuoteExpired);
  const filteredPerpsPairs = perpsPairs.filter((pair) =>
    `${pair.symbol}-USD ${pair.asset.name}`.toLowerCase().includes(perpsPairSearch.trim().toLowerCase()),
  );
  const marketFilterOptions: Record<MarketTab, Array<{ value: MarketFilter; label: string }>> = {
    stocks: [
      { value: "all", label: "All" },
      { value: "ai-tech", label: "AI & Tech" },
      { value: "big-brands", label: "Big Brands" },
      { value: "stock-economy", label: "Stock Market & Economy" },
      { value: "gaming", label: "Gaming" },
    ],
    crypto: [
      { value: "all", label: "All" },
      { value: "cronos", label: "Cronos Ecosystem" },
      { value: "memecoins", label: "Memecoins" },
      { value: "defi", label: "DeFi" },
    ],
    commodities: [
      { value: "all", label: "All" },
      { value: "gold-silver", label: "Gold & Silver" },
      { value: "oil", label: "Oil" },
      { value: "energy", label: "Energy" },
      { value: "precious-metals", label: "Precious Metal" },
    ],
    fx: [
      { value: "all", label: "All" },
      { value: "majors", label: "Majors" },
      { value: "crosses", label: "Crosses" },
    ],
    hot: [
      { value: "all", label: "All" },
      { value: "stocks", label: "Stocks" },
      { value: "crypto", label: "Crypto" },
    ],
    perps: [
      { value: "all", label: "All" },
      { value: "crypto", label: "Crypto" },
      { value: "stocks", label: "Stocks" },
      { value: "commodities", label: "Commodities" },
    ],
  };
  const marketFilterBar = (
    <MarketFilterBar
      options={marketFilterOptions[marketCategory]}
      value={marketFilter}
      onChange={setMarketFilter}
      searchOpen={marketSearchOpen}
      onSearchClick={() => setMarketSearchOpen((open) => !open)}
    />
  );
  const marketSearchField = marketSearchOpen ? (
    <label className="market-search market-search-inline">
      <Search size={16} />
      <Input
        className="wallet-search-input"
        aria-label="Search markets"
        value={selectedAssetSearch}
        onChange={(event) => setSelectedAssetSearch(event.target.value)}
        placeholder="Search markets"
      />
      <button type="button" className="market-search-close" aria-label="Close market search" onClick={() => {
        setSelectedAssetSearch("");
        setMarketSearchOpen(false);
      }}>×</button>
    </label>
  ) : null;
  const manageableAssets = marketAssets
    .filter((asset) => asset.category === "crypto" || asset.category === "rwa")
    .sort((left, right) => {
      const leftIndex = ASSETS.findIndex((asset) => asset === left.symbol);
      const rightIndex = ASSETS.findIndex((asset) => asset === right.symbol);
      return (leftIndex < 0 ? ASSETS.length : leftIndex) - (rightIndex < 0 ? ASSETS.length : rightIndex);
    })
    .filter((asset) => {
      const walletAsset = getAssetForMarketQuote(asset);
      return `${asset.symbol} ${asset.name} ${walletAsset ? getAssetDisplaySymbol(walletAsset) : ""}`.toLowerCase().includes(tokenSearch.trim().toLowerCase());
    });
  const earnPoolCandidates = earnPools.filter((pool) =>
    earnCategory === "All" ||
    (earnCategory === "Stablecoins" && pool.asset === "USDC") ||
    (earnCategory === "Staking" && pool.asset !== "USDC"),
  );
  const earnPoolAssets = earnPoolCandidates
    .filter((pool) => `${getAssetDisplaySymbol(pool.asset)} ${ASSET_NAMES[pool.asset]}`.toLowerCase().includes(earnSearch.trim().toLowerCase()));
  const selectedEarnPool = earnPools.find((pool) => pool.asset === earnDepositAsset);
  const selectedEarnPosition = earnPositions.find((position) => position.id === earnPositionId);
  const earnDepositPrice = earnDepositAsset
    ? prices[earnDepositAsset]
    : null;
  const earnDepositUsd = earnDepositPrice === null
    ? null
    : formatUsd((Number(earnDepositAmount) || 0) * earnDepositPrice);
  const earnDepositBalance = earnDepositAsset
    ? formatBase(
        earnAction === "DEPOSIT"
          ? balances[earnDepositAsset]
          : earnAction === "WITHDRAW"
            ? selectedEarnPosition?.principalBase ?? "0"
            : selectedEarnPosition?.claimableBase ?? "0",
        earnDepositAsset,
        2,
      )
    : "0";
  const earnDepositBalanceDisplay = earnDepositBalance.includes(".")
    ? earnDepositBalance
    : `${earnDepositBalance}.00`;
  const earnMaximumBase = earnAction === "DEPOSIT"
    ? selectedEarnPool
      ? [BigInt(balances[selectedEarnPool.asset]), BigInt(selectedEarnPool.availableBase)]
        .reduce((smallest, value) => value < smallest ? value : smallest).toString()
      : "0"
    : earnAction === "WITHDRAW"
      ? selectedEarnPosition?.principalBase ?? "0"
      : selectedEarnPosition?.claimableBase ?? "0";
  const earnAnnualEstimateBase = earnDepositAsset && selectedEarnPool
    ? (() => {
        try {
          return (BigInt(amountToBase(earnDepositAmount || "0", earnDepositAsset)) *
            BigInt(selectedEarnPool.apyBps) / 10_000n).toString();
        } catch {
          return "0";
        }
      })()
    : "0";
  const earnBalanceUsd = earnPositions.reduce((sum, position) => {
    const principal = baseAmountAsNumber(position.principalBase, position.asset);
    const rewards = baseAmountAsNumber(position.accruedRewardsBase, position.asset);
    return sum + (principal + rewards) * (prices[position.asset] ?? 0);
  }, 0);

  function openEarnDeposit(asset: Asset) {
    setEarnAction("DEPOSIT");
    setEarnPositionId(null);
    setEarnDepositAmount("0");
    setEarnConfirming(false);
    setEarnPasscode("");
    setEarnActionError("");
    setEarnDepositAsset(asset);
  }

  function openEarnPositionAction(position: EarnPositionState, action: "WITHDRAW" | "CLAIM") {
    setEarnAction(action);
    setEarnPositionId(position.id);
    setEarnDepositAmount(action === "WITHDRAW"
      ? formatBase(position.principalBase, position.asset)
      : formatBase(position.claimableBase, position.asset));
    setEarnConfirming(false);
    setEarnPasscode("");
    setEarnActionError("");
    setEarnDepositAsset(position.asset);
  }

  async function submitEarnAction() {
    if (!earnDepositAsset || !selectedEarnPool) {
      setEarnActionError("Earn wallet or pool is unavailable. Refresh and try again.");
      return;
    }
    if (!/^\d{6}$/.test(earnPasscode)) {
      setEarnActionError("Enter your 6-digit passcode to confirm.");
      return;
    }
    let amountBase: string;
    try {
      amountBase = earnAction === "CLAIM"
        ? selectedEarnPosition?.claimableBase ?? "0"
        : amountToBase(earnDepositAmount, earnDepositAsset);
    } catch (error) {
      setEarnActionError(error instanceof Error ? error.message : "Enter a valid amount.");
      return;
    }
    if (!/^[1-9]\d*$/.test(amountBase)) {
      setEarnActionError(earnAction === "CLAIM" ? "No rewards are currently available to claim." : "Enter an amount greater than zero.");
      return;
    }
    setEarnActionLoading(true);
    setEarnActionError("");
    try {
      const keystore = await loadLocalKeystore();
      if (!keystore) throw new Error("No encrypted wallet is saved on this device.");
      const content = await decryptKeystore(earnPasscode, keystore) as { derived: DerivedWallet };
      const keys = content.derived;
      if (walletKeys && keys.walletId !== walletKeys.walletId) {
        throw new Error("Unlocked wallet does not match the active wallet.");
      }
      if (!selectedEarnPool.fromAddress || selectedEarnPool.nonce === null) {
        throw new Error("Wallet address or transaction sequence is unavailable for this pool.");
      }
      const chain = ASSET_METADATA[earnDepositAsset].chain;
      const walletKey = getWalletKeyForChain(keys, chain);
      if (walletKey.address !== selectedEarnPool.fromAddress) throw new Error("Unlocked wallet address does not match this pool.");
      const payload: SignedPayload = {
        network: NETWORK,
        chain,
        from: selectedEarnPool.fromAddress,
        to: earnAction === "DEPOSIT" ? "ULT_EARN_POOL" :
          earnAction === "WITHDRAW" ? "ULT_EARN_WITHDRAWAL" : "ULT_EARN_REWARDS",
        asset: earnDepositAsset,
        amountBase,
        feeBase: "0",
        nonce: selectedEarnPool.nonce,
        ts: new Date().toISOString(),
        earn: {
          action: earnAction,
          ...(earnAction === "DEPOSIT" ? {} : { positionId: earnPositionId ?? undefined }),
          asset: earnDepositAsset,
          amountBase,
        },
      };
      const signature = await signWalletPayload(payload, walletKey);
      const response = await fetch(appPath("/api/earn"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ payload, signature }),
      });
      const result = await readJsonObjectResponse(response, "Earn action");
      if (!response.ok) throw new Error(String(result.error ?? "Earn action failed."));
      if (typeof result.simHash !== "string") throw new Error("Earn response did not include a transaction ID.");
      setEarnDepositAsset(null);
      setEarnConfirming(false);
      setEarnPasscode("");
      setMessage(`Earn ${earnAction.toLowerCase()} complete · ${result.simHash}`);
      await Promise.all([refreshWallet(), refreshEarnState()]);
    } catch (error) {
      setEarnActionError(error instanceof Error ? error.message : "Earn action failed.");
    } finally {
      setEarnActionLoading(false);
    }
  }

  function updateEarnDepositKey(key: string) {
    if (!earnDepositAsset) return;
    if (key === "delete") {
      setEarnDepositAmount((current) => current.length <= 1 ? "0" : current.slice(0, -1));
      return;
    }
    if (key === "clear") {
      setEarnDepositAmount("0");
      return;
    }
    if (key === ",") {
      setEarnDepositAmount((current) => current.includes(".") ? current : `${current}.`);
      return;
    }
    const decimals = ASSET_DECIMALS[earnDepositAsset];
    setEarnDepositAmount((current) => {
      if (current.includes(".") && (current.split(".")[1] ?? "").length >= decimals) return current;
      return current === "0" ? key : `${current}${key}`;
    });
  }

  function openMarketAsset(asset: MarketAssetQuote) {
    const supportedAsset = asset.walletSupported ? getAssetForMarketQuote(asset) : undefined;
    if (supportedAsset) {
      openAsset(supportedAsset);
      return;
    }
    setAssetChartTimeframe("1D");
    setAssetDetailTab("vibe");
    setSelectedMarketSymbol(asset.symbol);
    setView("market-asset");
  }

  if (booting) {
    return (
      <main className="boot-screen" role="status" aria-label="Loading Ult Wallet" aria-busy="true">
        <UltBrand/>
      </main>
    );
  }

  if (!authenticated) {
    if (onboarding === "create" && onboardingStep < 3) {
      return (
        <main className="auth-page auth-page-passcode">
          <section className="auth-panel auth-panel-passcode">
            <CreateMnemonicScreen
              step={onboardingStep === 1 ? 1 : 2}
              mnemonic={mnemonic}
              showPhrase={showBackup}
              prompts={quizPrompts}
              answers={quizAnswers}
              message={message}
              status={copyStatus}
              onTogglePhrase={() => setShowBackup((visible) => !visible)}
              onCopyPhrase={async () => {
                try {
                  await navigator.clipboard.writeText(mnemonic);
                  setMessage("");
                  setCopyStatus("Recovery phrase copied. Store it somewhere private.");
                } catch {
                  setCopyStatus("");
                  setMessage("Could not access the clipboard. Write the phrase down manually.");
                }
              }}
              onAnswerChange={(index, value) =>
                setQuizAnswers((answers) => answers.map((answer, answerIndex) =>
                  answerIndex === index ? value : answer,
                ))
              }
              onContinue={() => {
                if (onboardingStep === 1) {
                  setMessage("");
                  setShowBackup(true);
                  setOnboardingStep(2);
                  return;
                }
                const correct = quizPrompts.every((prompt, index) =>
                  prompt.word === quizAnswers[index].trim().toLowerCase(),
                );
                if (!correct) {
                  setMessage("Those words don’t match. Check your saved phrase and try again.");
                  return;
                }
                setMessage("");
                setOnboardingStep(3);
                setPasscode("");
                setConfirmPasscode("");
                setPasscodeStage("set");
              }}
              onBack={() => {
                setMessage("");
                if (onboardingStep === 2) {
                  setOnboardingStep(1);
                  return;
                }
                setMnemonic("");
                setWalletKeys(null);
                setOnboarding("none");
              }}
            />
          </section>
        </main>
      );
    }

    if (onboarding === "restore" && restoreStep === 3) {
      return (
        <main className="auth-page auth-page-passcode">
          <section className="auth-panel auth-panel-passcode">
            <RestoreImportScreen
              mnemonic={mnemonic}
              message={message}
              busy={busy}
              onMnemonicChange={(value) => {
                setMnemonic(value);
                setMessage("");
              }}
              onContinue={() => void restoreWallet()}
              onBack={() => {
                setMessage("");
                setConfirmPasscode("");
                setPasscodeStage("confirm");
                setRestoreStep(2);
              }}
            />
          </section>
        </main>
      );
    }

    const creatingPasscode = onboarding === "passcode-create" || (onboarding === "create" && onboardingStep === 3);
    const restoringPasscode = onboarding === "restore" && restoreStep < 3;
    if (onboarding === "unlock" || creatingPasscode || restoringPasscode) {
      const unlocking = onboarding === "unlock";
      const progress = restoringPasscode
        ? { label: "IMPORT WALLET", step: 1, total: 2 }
        : onboarding === "create"
          ? { label: "CREATE WALLET", step: 3, total: 3 }
          : undefined;
      const currentPasscode = unlocking
        ? unlockPasscode
        : passcodeStage === "set"
          ? passcode
          : confirmPasscode;

      return (
        <main className="auth-page auth-page-passcode">
          <section className="auth-panel auth-panel-passcode">
            <PasscodeEntryScreen
              title={unlocking ? "Enter passcode" : "Set passcode"}
              subtitle={
                unlocking
                  ? "Enter your 6-digit passcode to unlock your wallet."
                  : restoringPasscode
                    ? "Choose a 6-digit passcode for your wallet."
                    : creatingPasscode
                      ? "Your personal encrypted security layer."
                      : "Your personal security layer."
              }
              progress={progress}
              value={currentPasscode}
              confirming={!unlocking && passcodeStage === "confirm"}
              status={busy ? (unlocking ? "Unlocking wallet…" : "Securing wallet…") : message}
              busy={busy}
              footer={unlocking && (
                <button
                  type="button"
                  className="passcode-restore-link"
                  onClick={() => {
                    startRestoreWallet("unlock");
                  }}
                >
                  Restore with recovery phrase
                </button>
              )}
              onDigit={(digit) => {
                if (busy) return;
                if (unlocking) {
                  if (unlockPasscode.length >= 6) return;
                  const nextPasscode = `${unlockPasscode}${digit}`;
                  setUnlockPasscode(nextPasscode);
                  setMessage("");
                  if (nextPasscode.length === 6) void unlockWallet(nextPasscode);
                  return;
                }

                const current = passcodeStage === "set" ? passcode : confirmPasscode;
                if (current.length >= 6) return;
                const nextPasscode = `${current}${digit}`;
                if (passcodeStage === "set") {
                  setPasscode(nextPasscode);
                  setMessage("");
                  if (nextPasscode.length === 6) {
                    setConfirmPasscode("");
                    setPasscodeStage("confirm");
                    if (onboarding === "restore") setRestoreStep(2);
                  }
                  return;
                }

                setConfirmPasscode(nextPasscode);
                if (nextPasscode.length === 6) {
                  if (nextPasscode === passcode) {
                    setMessage("");
                    if (onboarding === "restore") {
                      setRestoreStep(3);
                    } else {
                      void finishCreate(nextPasscode, nextPasscode);
                    }
                  } else {
                    setConfirmPasscode("");
                    setMessage("Passcodes don’t match. Try again.");
                  }
                } else {
                  setMessage("");
                }
              }}
              onDelete={() => {
                if (unlocking) {
                  setUnlockPasscode((current) => current.slice(0, -1));
                } else if (passcodeStage === "set") {
                  setPasscode((current) => current.slice(0, -1));
                } else {
                  setConfirmPasscode((current) => current.slice(0, -1));
                }
                setMessage("");
              }}
              onReset={() => {
                setMessage("");
                if (unlocking) {
                  setUnlockPasscode("");
                } else {
                  setPasscode("");
                  setConfirmPasscode("");
                  setPasscodeStage("set");
                  if (onboarding === "restore") setRestoreStep(1);
                }
              }}
              onBack={() => {
                setMessage("");
                if (unlocking) {
                  setUnlockPasscode("");
                  setOnboarding("none");
                } else if (onboarding === "restore") {
                  setMessage("");
                  if (restoreStep === 3) {
                    setConfirmPasscode("");
                    setPasscodeStage("confirm");
                    setRestoreStep(2);
                  } else if (restoreStep === 2) {
                    setPasscode("");
                    setConfirmPasscode("");
                    setPasscodeStage("set");
                    setRestoreStep(1);
                  } else {
                    setPasscode("");
                    setConfirmPasscode("");
                    setMnemonic("");
                    setOnboarding(restoreReturnTo);
                  }
                } else if (onboarding === "passcode-create") {
                  setPasscode("");
                  setConfirmPasscode("");
                  setMnemonic("");
                  setWalletKeys(null);
                  setOnboarding("none");
                } else {
                  setPasscode("");
                  setConfirmPasscode("");
                  setPasscodeStage("set");
                  setOnboardingStep(2);
                }
              }}
            />
          </section>
        </main>
      );
    }

    return (
      <main className="auth-page">
        <section className={`auth-panel auth-panel-welcome ${localWalletRecords.length > 0 ? "auth-panel-welcome-has-wallet" : ""}`}>
          {localWalletRecords.length > 0 && (
            <header className="auth-welcome-topbar">
              <button
                type="button"
                className="passcode-back auth-welcome-return"
                onClick={() => {
                  setUnlockPasscode("");
                  setMessage("");
                  setOnboarding("unlock");
                }}
              >
                <ChevronLeft size={20} aria-hidden="true" />
                <span>Ult</span>
              </button>
            </header>
          )}
          <AuthCarousel />
          <div className="brand-lockup">
            <UltBrand />
            <h1>Trade what&apos;s hot.</h1>
          </div>
          <div className="auth-form welcome-actions">
            <button className="primary-button" disabled={busy} onClick={() => void beginCreate()}>
              <WalletIcon size={19} /> Create Web3 Wallet
            </button>
            <button className="outline-button" onClick={() => startRestoreWallet("none")}>
              <WalletIcon size={19} /> Import Web3 Wallet
            </button>
            <p className="terms-note">Your wallet · Your funds</p>
          </div>
          <p className="auth-footnote">Ult Network</p>
        </section>
      </main>
    );
  }

  const renderAssetRow = (asset: Asset) => {
    const amountValue = baseAmountAsNumber(balances[asset], asset);
    const usd = prices[asset] === null ? null : amountValue * prices[asset]!;
    const symbol = getAssetDisplaySymbol(asset);
    const balanceText = ["USDC", "USDT_ETH", "USDT_SOL", "USDT_BNB", "USDT_TRON"].includes(asset) && amountValue === 0
      ? "0.00"
      : formatBase(balances[asset], asset);
    return (
      <button className="wallet-asset-row" key={asset} onClick={() => openAsset(asset)}>
        <AssetMark asset={asset} size="sm" />
        <span className="wallet-asset-copy">
          <b>{symbol}</b>
          <span className="wallet-asset-change"><MarketChange value={priceChanges[asset]} /></span>
        </span>
        <span className="wallet-asset-value">
          <b>{showBalance ? (usd === null ? "—" : usd === 0 ? "$0" : formatUsd(usd)) : "••••"}</b>
          <small>{showBalance ? `${balanceText} ${symbol}` : "••••"}</small>
        </span>
      </button>
    );
  };

  const renderTokenDetail = ({
    symbol,
    name,
    priceUsd,
    change24h,
    walletAsset,
    quoteLabel,
    onBack,
  }: {
    symbol: string;
    name: string;
    priceUsd: number | null;
    change24h: number | null;
    walletAsset: Asset | null;
    quoteLabel: string;
    onBack: () => void;
  }) => {
    const displaySymbol = walletAsset ? getAssetDisplaySymbol(walletAsset) : symbol;
    const balanceAmount = walletAsset ? baseAmountAsNumber(balances[walletAsset], walletAsset) : null;
    const walletPrice = walletAsset ? priceUsd ?? prices[walletAsset] : null;
    const walletValue = balanceAmount === null || walletPrice === null ? null : balanceAmount * walletPrice;
    const detailTransactions = walletAsset
      ? transactions.filter((transaction) => transaction.asset === walletAsset)
      : [];
    const timeframes = ["1H", "4H", "1D", "1W", "1M", "3M", "1Y"] as const;
    const changeLabel = change24h === null
      ? "—"
      : `${change24h > 0 ? "+" : ""}${change24h.toFixed(2)}%`;
    const changeClass = change24h === null
      ? "token-detail-change-unavailable"
      : change24h >= 0
        ? "market-change-positive"
        : "market-change-negative";

    return (
      <main className="wallet-main token-detail-main">
        <div className="token-detail-header">
          <button className="token-detail-back" type="button" aria-label="Go back" onClick={onBack}>
            <ArrowLeft size={22} />
          </button>
          <button
            className="token-detail-identity"
            type="button"
            aria-haspopup="dialog"
            aria-expanded={tokenPickerTarget === "detail"}
            aria-label={`Select token, currently ${displaySymbol}`}
            onClick={() => openTokenPicker("detail")}
          >
            <AssetLogo symbol={symbol} asset={walletAsset ?? undefined} size="md" />
            <span><b>{displaySymbol}</b><small>{name}</small></span>
            <ChevronDown size={16} />
          </button>
        </div>
        <section className="token-detail-overview">
          <div className="token-detail-price">
            <strong>{priceUsd === null ? "Price unavailable" : formatUsd(priceUsd)}</strong>
            <div className="token-detail-change"><b className={changeClass}>{changeLabel}</b><span>24h</span></div>
            <div className="token-detail-balance">
              <span>{walletAsset ? "Your balance" : "Market only"}</span>
              <b>
                {walletAsset && balanceAmount !== null && walletValue !== null
                  ? <>{formatBase(balances[walletAsset], walletAsset)} {getAssetDisplaySymbol(walletAsset)}<small> · {walletValue === 0 ? "$0" : formatUsd(walletValue)}</small></>
                  : "Not supported in wallet"}
              </b>
            </div>
          </div>
          <div className="token-detail-actions">
            <button
              type="button"
              disabled={!walletAsset}
              title={walletAsset ? undefined : "This market only asset is not supported for swaps"}
              onClick={() => {
                if (walletAsset) openSwapEntry(walletAsset);
              }}
            >
              <ArrowLeftRight size={21} /><b>Swap</b>
            </button>
            <button
              type="button"
              disabled={!walletAsset}
              title={walletAsset ? undefined : "This market only asset is not supported for transfers"}
              onClick={() => walletAsset && beginSend(walletAsset)}
            >
              <Send size={21} /><b>Send</b>
            </button>
            <button
              type="button"
              disabled={!walletAsset}
              title={walletAsset ? undefined : "This market only asset is not supported for receiving"}
              onClick={() => {
                if (!walletAsset) return;
                openReceive(walletAsset, view);
              }}
            >
              <Download size={21} /><b>Receive</b>
            </button>
          </div>
        </section>

        <div className="token-chart-ranges" role="group" aria-label="Illustrative chart timeframe">
          {timeframes.map((timeframe) => (
            <button
              type="button"
              key={timeframe}
              aria-pressed={assetChartTimeframe === timeframe}
              className={assetChartTimeframe === timeframe ? "token-chart-range-active" : ""}
              onClick={() => setAssetChartTimeframe(timeframe)}
            >
              {timeframe}
            </button>
          ))}
        </div>
        <div
          className="token-price-chart"
          role="img"
          aria-label={`${assetChartTimeframe} chart for ${displaySymbol}; historical price data`}
        >
          <svg viewBox="0 0 640 250" preserveAspectRatio="none" aria-hidden="true">
            <path
              d="M0 108 L32 212 L66 168 L98 143 L130 138 L162 196 L194 236 L226 181 L258 224 L290 183 L322 130 L354 102 L386 53 L418 82 L450 105 L482 96 L514 116 L546 82 L578 60 L610 54 L640 60"
              fill="none"
              stroke="var(--success)"
              strokeWidth="4"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </svg>
          <span className="token-chart-mark">{priceUsd === null ? "—" : formatUsd(priceUsd)}</span>
        </div>

        <Tabs
          value={assetDetailTab}
          onValueChange={(value) => {
            if (value === "vibe" || value === "about") setAssetDetailTab(value);
          }}
        >
          <TabsList aria-label="Token information" className="token-detail-tabs">
            <TabsTrigger className="token-detail-tab-trigger" value="vibe">Vibe</TabsTrigger>
            <TabsTrigger className="token-detail-tab-trigger" value="about">About</TabsTrigger>
          </TabsList>
          <TabsContent className="token-detail-tab-content" value="vibe">
            <Card className="token-vibe-card">
            <CardContent className="token-vibe-grid">
              {["Market cap", "Volume 24h", "Circulating supply", "Market rank"].map((label) => (
                <div key={label}><span>{label}</span><b>—</b></div>
              ))}
            </CardContent>
            </Card>
          </TabsContent>
          <TabsContent className="token-detail-tab-content" value="about">
            <Card className="token-about-card">
            <CardContent>
              <b>{name} ({displaySymbol})</b>
              <p>{quoteLabel}. Additional project metrics and historical data are unavailable.</p>
              <small>{walletAsset ? "Supported wallet asset." : "Market reference only; not supported as a wallet balance."}</small>
            </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <section className="token-activity-section">
          <div className="token-activity-heading">
            <h2>Activity</h2>
          </div>
          {detailTransactions.length
            ? <div className="activity-list">{detailTransactions.map(renderTransaction)}</div>
            : <div className="token-activity-empty">No transactions yet.</div>}
        </section>
        <button
          className="token-detail-buy-button"
          type="button"
          title="Purchases are unavailable; open Support for assistance."
          onClick={() => requestAssetPurchase(symbol)}
        >
          Buy
        </button>
      </main>
    );
  };

  const renderMarketLeader = (asset: Asset) => (
    <button className="market-leader-row" key={asset} onClick={() => openAsset(asset)}>
      <AssetMark asset={asset} />
      <span className="market-leader-copy">
        <b>{ASSET_NAMES[asset]}</b>
        <small>{getAssetDisplaySymbol(asset)}</small>
      </span>
      <span className="market-leader-value">
        <b>{formatUsd(prices[asset])}</b>
        <MarketChange value={priceChanges[asset]} />
      </span>
    </button>
  );

  const renderTransaction = (transaction: TransactionRow, index: number) => {
    const isIncoming = wallets.some((wallet) => wallet.address === transaction.to);
    const title = transaction.type === "FAUCET"
      ? "Faucet credit"
      : transaction.type === "SWAP"
        ? isIncoming ? "Swap received" : "Swap sent"
        : isIncoming ? "Received" : "Sent";
    const amountValue = formatBase(transaction.amountBase, transaction.asset);
    return (
      <Link className="activity-row" href={`/terminal/tx/${transaction.simHash}`} key={`${transaction.simHash}-${index}`}>
        <span className={`activity-icon ${isIncoming ? "activity-incoming" : ""}`}>
          {isIncoming ? <ArrowDownLeft size={19} /> : <ArrowUpRight size={19} />}
        </span>
        <span className="activity-copy">
          <b>{title}</b>
          <small>{getAssetName(transaction.asset)} · {new Date(transaction.createdAt).toLocaleDateString()}</small>
        </span>
        <span className="activity-value">
          <b>{isIncoming ? "+" : "−"}{amountValue} {getAssetDisplaySymbol(transaction.asset)}</b>
          <small className={`status-label status-${transaction.status.toLowerCase()}`}>
            {transaction.status === "CONFIRMED" ? "Confirmed" : transaction.status === "PENDING" ? `Confirming ${transaction.confirmations}` : transaction.status}
          </small>
        </span>
      </Link>
    );
  };

  return (
    <AssetLogoProvider assets={marketAssets}>
      <div className={`wallet-shell ${view === "swap" ? "wallet-shell-swap" : ""} ${view === "asset" || view === "market-asset" ? "wallet-shell-token-detail" : ""} ${view === "receive" ? "wallet-shell-receive" : ""} ${view === "token-management" ? "wallet-shell-token-management" : ""} ${view === "activity" ? "wallet-shell-activity" : ""} ${view === "earn" ? "wallet-shell-earn" : ""} ${view === "support" ? "wallet-shell-support" : ""} ${view === "send-address" || view === "send-amount" || view === "send-review" ? "wallet-shell-send" : ""}`}>
      {view !== "perps" && view !== "swap" && view !== "asset" && view !== "market-asset" && view !== "receive" && view !== "token-management" && view !== "activity" && view !== "settings" && view !== "earn" && view !== "support" && view !== "send-address" && view !== "send-amount" && view !== "send-review" && (
      <AppHeader
        className={`${view === "home" ? "app-header-explore" : ""} ${view === "markets" ? "app-header-explore" : ""}`}
        brand={<button className="brand-button" onClick={() => { setWalletMenuId(null); setDeleteWalletId(null); setSettingsSheet("wallets"); }} aria-label="Open wallets">
          <UltBrand compact /></button>}
        actions={
          view === "home" ? (
            <>
              <button className="topup-button" onClick={openTopUpSupport}><span>＋ Top up</span></button>
              <button className="icon-button" aria-label="Support" onClick={openGeneralSupport}><Headphones size={22} /></button>
            </>
          ) : view === "markets" ? (
            <button className="topup-button" onClick={openTopUpSupport}><span>＋ Top up</span></button>
          ) : (
            <>
              <button className="icon-button header-only-desktop" aria-label="Scan receive address" onClick={() => openReceive(selectedAsset, view)}><ScanLine size={22} /></button>
              <button className="icon-button" aria-label="Past activity" onClick={() => setView("activity")}><Clock3 size={22} /></button>
              <button className="icon-button" aria-label="Settings" onClick={() => setView("settings")}><Settings size={22} /></button>
              <button className="icon-button" aria-label="Support" onClick={openGeneralSupport}><Headphones size={22} /></button>
              <button className="topup-button" onClick={openTopUpSupport}><span>＋ Top up</span></button>
            </>
          )
        }
      />
      )}
      {view === "home" && (
        <main className="wallet-main explore-main">
          <div className="home-tabs">
            <span className="selected-pill">For you</span>
            {role === "ADMIN" && <Link className="admin-link" href="/admin">Admin console <ArrowRight size={14} /></Link>}
          </div>
          <section className="balance-hero">
            <div className="section-eyebrow">Total value <button className="subtle-icon" aria-label="Toggle balance visibility" onClick={() => setShowBalance((visible) => !visible)}>{showBalance ? <Eye size={16} /> : <EyeOff size={16} />}</button></div>
            <div className="total-value">{showBalance ? formatUsd(totalUsd) : "••••••"}</div>
            <div className="balance-caption" aria-label="24-hour portfolio change unavailable">
              <MarketChange value={walletPortfolioChange} />
              <span>24h</span>
            </div>
          </section>

          <section className="content-section market-preview explore-movers">
            <div className="section-heading">
              <h2>Top movers</h2>
              <button className="section-chevron" aria-label="View all assets" onClick={() => setView("markets")}><ChevronRight size={24} /></button>
            </div>
            <div className="market-mover-list">
              {marketOrder.map((asset) => (
                <button className="market-mover-card" key={asset} onClick={() => openAsset(asset)}>
                  <AssetMark asset={asset} size="sm" />
                  <b>{getAssetDisplaySymbol(asset)}</b>
                  <strong>{formatUsd(prices[asset])}</strong>
                  <MarketChange value={priceChanges[asset]} />
                </button>
              ))}
            </div>
          </section>

          <section className="content-section explore-hot-new">
            <div className="section-heading">
              <h2>Hot &amp; new</h2>
              <button className="section-chevron" aria-label="View all assets" onClick={() => setView("markets")}><ChevronRight size={24} /></button>
            </div>
            <div className="hot-new-grid">
              {hotNewSymbols.map((symbol) => {
                const supportedAsset = getAssetForSymbol(symbol);
                const quote = marketAssets.find((asset) => asset.symbol === symbol);
                const price = supportedAsset ? prices[supportedAsset] : quote?.priceUsd ?? null;
                const change = supportedAsset ? priceChanges[supportedAsset] : quote?.change24h ?? null;
                return (
                <button
                  className="hot-new-pill"
                  key={symbol}
                  onClick={() => {
                    if (supportedAsset) openAsset(supportedAsset);
                    else if (quote) openMarketAsset(quote);
                    else {
                      setSelectedMarketSymbol(symbol);
                      setView("market-asset");
                    }
                  }}
                >
                  <div className="flex items-center gap-2 justify-between">
                    <AssetMark asset={symbol} size="sm" />
                    <span className="hot-new-copy">
                      <b>{symbol}</b>
                      <MarketChange value={change} />
                    </span>
                  </div>
                  <span className="hot-new-price">{price === null ? "—" : formatUsd(price)}</span>
                </button>
                );
              })}
            </div>
          </section>

          <section className="content-section explore-leaders">
            <div className="market-leaderboards">
              <section className="market-leader-section">
                <div className="section-heading">
                  <h2>Top gainers</h2>
                </div>
                <Card className="market-leader-card">
                  <CardContent className="market-leader-list">
                    {gainerSide.map(renderMarketLeader)}
                  </CardContent>
                </Card>
              </section>
              <section className="market-leader-section">
                <div className="section-heading">
                  <h2>Top losers</h2>
                </div>
                <Card className="market-leader-card">
                  <CardContent className="market-leader-list">
                    {loserSide.map(renderMarketLeader)}
                  </CardContent>
                </Card>
              </section>
            </div>
          </section>

          {transactions.length > 0 && (
            <section className="content-section activity-preview">
              <div className="section-heading">
                <h2>Recent activity</h2>
                <button className="section-chevron" aria-label="View all activities" onClick={() => setView("activity")}><ChevronRight size={24} /></button>
              </div>
              <div className="activity-list">{transactions.slice(0, 3).map(renderTransaction)}</div>
            </section>
          )}
        </main>
      )}

      {view === "markets" && (
        <main className="wallet-main market-screen">
          <Tabs
            className="market-tabs"
            value={marketCategory}
            onValueChange={(value) => {
              if (value === "stocks" || value === "crypto" || value === "commodities" || value === "fx" || value === "hot" || value === "perps") {
                setMarketCategory(value);
                setMarketFilter("all");
                setSelectedAssetSearch("");
                setMarketSearchOpen(false);
              }
            }}
          >
            <TabsList aria-label="Market categories" className="market-category-tabs">
              <TabsTrigger className="market-category-trigger" value="stocks">Stocks</TabsTrigger>
              <TabsTrigger className="market-category-trigger" value="crypto">Crypto</TabsTrigger>
              <TabsTrigger className="market-category-trigger" value="commodities">Commodities</TabsTrigger>
              <TabsTrigger className="market-category-trigger" value="fx">Foreign Exchange</TabsTrigger>
              <TabsTrigger className="market-category-trigger" value="hot">Hot &amp; new</TabsTrigger>
              <TabsTrigger className="market-category-trigger" value="perps">Perps</TabsTrigger>
            </TabsList>
            <TabsContent value="stocks" className="market-category-content">
              <div className="market-trending-heading"><h1>Trending</h1></div>
              <MarketTrendingCarousel assets={trendingAssets} onSelect={openMarketAsset} />
              {marketFilterBar}
              {marketSearchField}
              <AssetList assets={displayedMarketAssets} onSelect={openMarketAsset} />
            </TabsContent>
            <TabsContent value="crypto" className="market-category-content">
              <div className="market-trending-heading"><h1>Trending</h1></div>
              <MarketTrendingCarousel assets={trendingAssets} onSelect={openMarketAsset} />
              {marketFilterBar}
              {marketSearchField}
              <AssetList assets={displayedMarketAssets} onSelect={openMarketAsset} />
            </TabsContent>
            <TabsContent value="commodities" className="market-category-content">
              <div className="market-trending-heading"><h1>Trending</h1></div>
              <MarketTrendingCarousel assets={trendingAssets} onSelect={openMarketAsset} />
              {marketFilterBar}
              {marketSearchField}
              <AssetList assets={displayedMarketAssets} onSelect={openMarketAsset} />
            </TabsContent>
            <TabsContent value="fx" className="market-category-content">
              <div className="market-trending-heading">
                <h1>Trending</h1>
              </div>
              <CurrencyPairTrendingCarousel pairs={currencyPairs} />
              {marketFilterBar}
              {marketSearchField}
              <CurrencyPairList pairs={displayedCurrencyPairs} />
            </TabsContent>
            <TabsContent value="hot" className="market-category-content">
              <div className="market-trending-heading"><h1>Trending</h1></div>
              <MarketTrendingCarousel assets={trendingAssets} onSelect={openMarketAsset} />
              {marketFilterBar}
              {marketSearchField}
              <AssetList assets={displayedMarketAssets} onSelect={openMarketAsset} />
            </TabsContent>
            <TabsContent value="perps" className="market-category-content">
              <div className="market-trending-heading"><h1>Trending</h1></div>
              <MarketTrendingCarousel assets={trendingAssets} onSelect={openMarketAsset} />
              {marketFilterBar}
              {marketSearchField}
              <AssetList assets={displayedMarketAssets} onSelect={openMarketAsset} />
            </TabsContent>
          </Tabs>
          <p className="market-screen-disclaimer">
            <ShieldCheck size={13} />
            {marketCategory === "fx"
              ? currencyPairSource === "frankfurter"
                ? `Frankfurter daily reference rates${currencyRateDate ? ` · ${currencyRateDate}` : ""}; rates are indicative and may differ from live market rates`
                : "Ult market data. Rates are indicative and may differ from live market rates"
              : marketCategory === "stocks" || marketCategory === "commodities"
                ? "Ult market data. Rates are indicative and may differ from live market rates"
              : marketCategory === "perps"
                ? "Ult market. Perpetual futures available for trading in this wallet."
                : marketCategory === "crypto"
                  ? "Ult market data. Rates are indicative and may differ from live market rates"
                  : "Ult makrket data. Rates are indicative and may differ from live market rates"}
          </p>
        </main>
      )}

      {view === "market-asset" && selectedMarketAsset && (
        renderTokenDetail({
          symbol: selectedMarketAsset.symbol,
          name: selectedMarketAsset.name,
          priceUsd: selectedMarketAsset.priceUsd,
          change24h: selectedMarketAsset.change24h,
          walletAsset: null,
          quoteLabel: selectedMarketAsset.provider === "yahoo-finance"
            ? "Yahoo Finance · delayed quote"
            : "CoinGecko market quote",
          onBack: () => setView("markets"),
        })
      )}

      {view === "wallet" && (
        <main className="wallet-main subpage-main wallet-assets-main">
          <section className="wallet-total-summary" aria-label="Portfolio value">
            <div className="wallet-total-label">
              <span>Total value</span>
              <button
                type="button"
                aria-label={showBalance ? "Hide portfolio values" : "Show portfolio values"}
                onClick={() => setShowBalance((visible) => !visible)}
              >
                {showBalance ? <Eye size={18} /> : <EyeOff size={18} />}
              </button>
            </div>
            <b className="wallet-total-amount">{showBalance ? (totalUsd === 0 ? "$0" : formatUsd(totalUsd)) : "••••"}</b>
            <div className="wallet-total-change">
              <MarketChange value={walletPortfolioChange} />
              <span>24h</span>
            </div>
          </section>
          <div className="wallet-assets-heading"><h1>Assets</h1></div>
          <div className="wallet-assets-list" aria-label="Wallet assets">
            {orderedVisibleAssets.map((asset) => renderAssetRow(asset))}
            {orderedVisibleAssets.length === 0 && (
              <p className="wallet-assets-empty">No assets shown. Manage Crypto to add supported assets.</p>
            )}
          </div>
          <button className="wallet-manage-button" type="button" onClick={() => setView("token-management")}>
            Manage Crypto <SlidersHorizontal size={17} />
          </button>
          <section className="wallet-earn-preview">
            <h2>Earn</h2>
            <button type="button" onClick={() => setView("earn")}>Explore Earn</button>
          </section>
        </main>
      )}

      {view === "token-management" && (
        <main className="wallet-main token-management-main">
          <ScreenHeader title="Token management" onBack={() => setView("wallet")} />
          <label className="market-search token-search">
            <Search size={18} />
            <Input className="wallet-search-input" aria-label="Search tokens" value={tokenSearch} onChange={(event) => setTokenSearch(event.target.value)} placeholder="Search token" />
          </label>
          <p className="settings-intro">Focus on the assets that matter.</p>
          {savingVisibleAssets && <p className="settings-intro" role="status">Saving your asset preferences…</p>}
          <div className="asset-list token-management-list">
            {manageableAssets.map((asset) => {
              const walletAsset = getAssetForMarketQuote(asset);
              const hasBalance = walletAsset ? BigInt(balances[walletAsset]) > 0n : false;
              return (
                <label className={`token-toggle-row ${walletAsset ? "" : "token-toggle-row-unavailable"}`} key={asset.id}>
                  <AssetLogo symbol={asset.symbol} asset={walletAsset} />
                  <span className="asset-row-copy">
                    <b>{walletAsset ? getAssetDisplaySymbol(walletAsset) : asset.name}</b>
                    <small>
                      {walletAsset
                        ? `${formatBase(balances[walletAsset], walletAsset)} ${getAssetDisplaySymbol(walletAsset)}${hasBalance ? " · Always shown while balance remains" : ""}`
                        : "Unavailable"}
                    </small>
                  </span>
                  <Switch
                    className="token-visibility-switch"
                    checked={walletAsset ? visibleAssets.includes(walletAsset) || hasBalance : false}
                    disabled={!walletAsset || savingVisibleAssets || hasBalance}
                    onCheckedChange={(checked) => {
                      if (!walletAsset) return;
                      void updateVisibleAssetVisibility(walletAsset, checked);
                    }}
                    aria-label={walletAsset
                      ? `Show ${asset.name} on wallet`
                      : `${asset.name} is unavailable`}
                  />
                </label>
              );
            })}
            {manageableAssets.length === 0 && (
              <p className="token-management-empty">No tokens match “{tokenSearch}”. Try another name or symbol.</p>
            )}
          </div>
        </main>
      )}

      {view === "activity" && (
        <main className="wallet-main activity-main">
          <ScreenHeader title="Past Activity" onBack={navigateBack} />
          <div className="activity-filter-row">
            {(["All", ...ASSETS] as Array<"All" | Asset>).map((filter) => (
              <button
                className={`filter-pill ${filter === activityFilter ? "filter-selected" : ""}`}
                key={filter}
                onClick={() => setActivityFilter(filter)}
                aria-pressed={filter === activityFilter}
              >
                {filter === "All" ? "Spot" : filter}
              </button>
            ))}
          </div>
          {transactions.filter((transaction) => activityFilter === "All" || transaction.asset === activityFilter).length ? (
            <div className="activity-list">
              {transactions
                .filter((transaction) => activityFilter === "All" || transaction.asset === activityFilter)
                .map(renderTransaction)}
            </div>
          ) : (
            <div className="empty-state activity-empty">
              <h2>No Past Activity</h2>
              <p>Your move will appear here.</p>
            </div>
          )}
        </main>
      )}

      {view === "settings" && (
        <main className="wallet-main subpage-main">
          <ScreenHeader title="Settings" onBack={navigateBack} />
          <div className="profile-summary">
            <div className="profile-avatar">U</div>
            <b>{handle || "Wallet 1"}</b>
            <small>{shortenAddress(wallets.find((wallet) => wallet.chain === "ETH")?.address ?? "")}</small>
          </div>
          <SettingsGroup title="Security">
            <button className="settings-row" onClick={() => { setRevealPasscode(""); setRevealedMnemonic(""); setSettingsSheet("recovery"); }}>
              <span><b>Recovery phrase</b><small>Passcode protected</small></span><ChevronRight size={20} />
            </button>
            <button className="settings-row" onClick={() => { setExportPasscode(""); setSettingsSheet("export"); }}>
              <span><b>Export encrypted keystore</b><small>Encrypted backup file</small></span><ChevronRight size={20} />
            </button>
            <button className="settings-row" onClick={() => setSettingsSheet("passcode")}>
              <span><b>Change passcode</b><small>Update local wallet encryption</small></span><ChevronRight size={20} />
            </button>
          </SettingsGroup>
          <SettingsGroup title="Profile">
            <div className="settings-handle-field">
              <button className="settings-row" onClick={() => setSettingsSheet("handle")}>
                <span><b>Public handle</b><small>{handle || "Choose a handle"}</small></span><ChevronRight size={20} />
              </button>
            </div>
          </SettingsGroup>
          <SettingsGroup title="Assets">
            <button className="settings-row" onClick={() => setView("token-management")}>
              <span><b>Token management</b><small>Choose visible assets</small></span><ChevronRight size={20} />
            </button>
            <button className="settings-row" onClick={() => setView("activity")}>
              <span><b>Transaction history</b><small>{transactions.length} transactions</small></span><ChevronRight size={20} />
            </button>
          </SettingsGroup>
          <SettingsGroup title="Network">
            <div className="settings-row settings-static"><span><b>Ult Network</b><small>Wallet network</small></span><span className="ledger-status-dot" /></div>
            <div className="settings-row settings-static"><span><b>External deposits</b><small>Supported</small></span><CircleHelp size={18} /></div>
          </SettingsGroup>
          <SettingsGroup title="Support">
            <Link className="settings-row" href="/terminal"><span><b>Ult Explorer</b><small>Network activity</small></span><ChevronRight size={20} /></Link>
            {role === "ADMIN" && <Link className="settings-row" href="/admin"><span><b>Admin console</b><small>Restricted admin tools</small></span><ChevronRight size={20} /></Link>}
            {(role === "ADMIN" || role === "SUPPORT") && <Link className="settings-row" href="/admin?tab=support"><span><b>Support workspace</b><small>{role === "SUPPORT" ? "Support-only access" : "Support inbox"}</small></span><ChevronRight size={20} /></Link>}
          </SettingsGroup>
          <button className="danger-outline full-button" onClick={() => void lockWallet()}><LockKeyhole size={17} /> Lock wallet</button>
        </main>
      )}

      {view === "send-address" && (
        <main className="wallet-main flow-main send-page send-address-page">
          <ScreenHeader title="Sending" onBack={navigateBack} right={<button className="icon-button" aria-label="Close send" onClick={() => setView("home")}><X size={23} /></button>} />
          <div className="send-asset-summary">
            <AssetMark asset={selectedAsset} />
            <span><b>{ASSET_NAMES[selectedAsset]}</b><small>Balance {formatBase(balances[selectedAsset], selectedAsset)} {getAssetDisplaySymbol(selectedAsset)}</small></span>
          </div>
          <section className="send-form-section">
            <div className="send-network-section">
              <p className="send-field-title">Network</p>
              <div className="send-network-options">
                <span className="send-network-chip" aria-label={`${getExplorerNetwork(ASSET_METADATA[selectedAsset].chain)?.name ?? selectedAsset} selected`}>
                  <span className="network-dot" />
                  {getExplorerNetwork(ASSET_METADATA[selectedAsset].chain)?.name ?? selectedAsset}
                </span>
              </div>
              {/* <p className="send-network-note">Transfers are recorded on the Ult Network.</p> */}
            </div>
            <label className="field-label" htmlFor="recipient-address">Recipient address</label>
            <div className={`recipient-input-wrap${recipient.trim() && !isRecipientAddressValid ? " recipient-input-invalid" : ""}`}>
              <Input
                id="recipient-address"
                className="wallet-input"
                autoComplete="off"
                spellCheck={false}
                value={recipient}
                aria-invalid={recipient.trim().length > 0 && !isRecipientAddressValid}
                aria-describedby={`send-recipient-help${sendAddressHelpOpen ? " send-recipient-help-detail" : ""}`}
                onChange={(event) => setRecipient(event.target.value.trim())}
                placeholder={`Enter ${getExplorerNetwork(ASSET_METADATA[selectedAsset].chain)?.name ?? selectedAsset} address`}
              />
              <button type="button" className="recipient-qr-button" disabled aria-label="QR scanning unavailable" title="Camera scanning is unavailable"><QrCode size={20} /></button>
            </div>
            <p className={`send-recipient-help${recipient.trim() && !isRecipientAddressValid ? " send-recipient-help-error" : ""}`} id="send-recipient-help">
              {recipient.trim() && !isRecipientAddressValid
                ? `Enter a valid ${getExplorerNetwork(ASSET_METADATA[selectedAsset].chain)?.name ?? selectedAsset} address.`
                : (
                  <>
                    Only addresses with same network can receive.{" "}
                    <button
                      type="button"
                      aria-expanded={sendAddressHelpOpen}
                      aria-controls="send-recipient-help-detail"
                      onClick={() => setSendAddressHelpOpen((open) => !open)}
                    >
                      Learn more
                    </button>
                  </>
                )}
            </p>
            {sendAddressHelpOpen && (
              <p className="send-recipient-info" id="send-recipient-help-detail">
                Only correctly formatted addresses on the network can receive. Domains and external transfers aren’t supported.
              </p>
            )}
          </section>
          {message && <div className="inline-message error-message">{message}</div>}
          <div className="send-action-dock">
            <p className="send-action-hint" aria-live="polite">
              {!recipient.trim()
                ? "Enter an address to continue"
                : isRecipientAddressValid
                  ? "Address format looks valid"
                  : "Check the address format above"}
            </p>
            <button
              className="token-detail-buy-button"
              disabled={!isRecipientAddressValid}
              onClick={() => { setMessage(""); setView("send-amount"); }}
            >
              Next
            </button>
          </div>
        </main>
      )}

      {view === "send-amount" && (
        <main className="wallet-main flow-main send-page amount-flow">
          <ScreenHeader title={`Send ${getAssetDisplaySymbol(selectedAsset)}`} onBack={navigateBack} right={<button className="icon-button" aria-label="Close send" onClick={() => setView("home")}><X size={23} /></button>} />
          <div className="balance-line">
            <AssetMark asset={selectedAsset} />
            <span><b>Balance {getAssetDisplaySymbol(selectedAsset)}</b><small>{ASSET_NAMES[selectedAsset]}</small></span>
            <strong>{formatBase(balances[selectedAsset], selectedAsset)} {getAssetDisplaySymbol(selectedAsset)}</strong>
          </div>
          <div className="send-amount-content">
            <div className="amount-entry">
              <div className="amount-value-line">
                <span className="amount-number">{amount || "0"}</span>
                <span className="amount-symbol">{getAssetDisplaySymbol(selectedAsset)}</span>
              </div>
              <span className="amount-usd">≈ {formatUsd(prices[selectedAsset] === null ? null : (Number(amount || 0) || 0) * prices[selectedAsset]!)} USD</span>
            </div>
            <div className="send-amount-controls">
              <div className="max-row">
                <button className="clear-amount" onClick={() => setAmount("")}>Clear</button>
                <button className="max-amount" onClick={setMaxAmount}>Max amount</button>
              </div>
              <div className="numeric-keypad">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "delete"].map((key) => (
                  <button key={key} onClick={() => updateKeypad(key)} aria-label={key === "delete" ? "Delete digit" : key === "," ? "Decimal separator" : key}>
                    {key === "delete" ? <span className="backspace-glyph">⌫</span> : key}
                  </button>
                ))}
              </div>
              {message && <div className="inline-message error-message">{message}</div>}
              <button
                className="primary-button flow-bottom-button"
                disabled={!amount || BigInt((() => { try { return amountToBase(amount, selectedAsset); } catch { return "0"; } })()) <= BigInt(0)}
                onClick={() => {
                  try {
                    const amountBase = BigInt(amountToBase(amount, selectedAsset));
                    const available = BigInt(balances[selectedAsset]);
                    const total = amountBase + BigInt(FEES[selectedAsset]);
                    if (total > available) {
                      setMessage("Insufficient balance for amount and fee.");
                      return;
                    }
                    setMessage("");
                    setView("send-review");
                  } catch (error) {
                    showError(error);
                  }
                }}
              >
                Send
              </button>
            </div>
          </div>
        </main>
      )}

      {view === "send-review" && (
        <main className="wallet-main flow-main send-page send-review-page">
          <ScreenHeader title="Review transfer" onBack={navigateBack} right={<button className="icon-button" aria-label="Close send" onClick={() => setView("home")}><X size={23} /></button>} />
          <div className="review-asset"><AssetMark asset={selectedAsset} /><div><b>{ASSET_NAMES[selectedAsset]}</b><small>{getExplorerNetwork(ASSET_METADATA[selectedAsset].chain)?.name ?? selectedAsset} · Wallet</small></div></div>
          <div className="review-total">
            <b>{amount} <span>{getAssetDisplaySymbol(selectedAsset)}</span></b>
            <small>≈ {formatUsd(prices[selectedAsset] === null ? null : (Number(amount || 0) || 0) * prices[selectedAsset]!)}</small>
          </div>
          <div className="review-card">
            <ReviewLine label="Recipient" value={shortenAddress(recipient)} />
            <ReviewLine label="Amount" value={`${amount} ${getAssetDisplaySymbol(selectedAsset)}`} />
            <ReviewLine label="Wallet fee" value={`${formatBase(FEES[selectedAsset], selectedAsset)} ${getAssetDisplaySymbol(selectedAsset)}`} />
            <ReviewLine label="Total" value={`${formatBase((BigInt(amountToBase(amount, selectedAsset)) + BigInt(FEES[selectedAsset])).toString(), selectedAsset)} ${getAssetDisplaySymbol(selectedAsset)}`} strong />
          </div>
          <div className="ledger-disclosure-card"><ShieldCheck size={17} /><span>Wallet activity is broadcast to public networks.</span></div>
          <div className="send-review-actions">
            <label className="field-label" htmlFor="send-confirm-passcode">Confirm with your 6-digit passcode</label>
            <Input id="send-confirm-passcode" className="wallet-input passcode-field" type="password" inputMode="numeric" maxLength={6} value={sendPasscode} onChange={(event) => setSendPasscode(event.target.value.replace(/\D/g, ""))} />
            {message && <div className="inline-message error-message">{message}</div>}
            <button className="primary-button flow-bottom-button" disabled={busy || !/^\d{6}$/.test(sendPasscode)} onClick={() => void submitTransfer()}>
              {busy ? "Signing…" : "Confirm & send"}
            </button>
          </div>
        </main>
      )}

      {view === "receive" && (
        <main className="wallet-main flow-main receive-main">
          <ScreenHeader title="Receive address" onBack={navigateBack} right={<button className="icon-button" aria-label="Close receive" onClick={() => setView("home")}><X size={23} /></button>} />
          <div className="receive-content">
            <div className="qr-frame">
              <QRCodeSVG value={activeAddress || ""} size={176} bgColor="#ffffff" fgColor="#111111" level="M" />
              <button
                className={`qr-mark qr-mark-${selectedAsset.toLowerCase()}`}
                type="button"
                aria-label={`Choose token, currently ${getAssetDisplaySymbol(selectedAsset)}`}
                aria-haspopup="dialog"
                aria-expanded={tokenPickerTarget === "receive"}
                onClick={() => openTokenPicker("receive")}
              >
                <AssetLogo symbol={getAssetSymbol(selectedAsset)} asset={selectedAsset} size="sm" />
              </button>
            </div>
            <h2>Your {ASSET_NAMES[selectedAsset]} address</h2>
            <p className="receive-description">
              Use this address to receive {getAssetDisplaySymbol(selectedAsset)} on {getExplorerNetwork(ASSET_METADATA[selectedAsset].chain)?.name ?? ASSET_NAMES[selectedAsset]}.
            </p>
            <button className="address-copy" type="button" aria-label={`Copy ${getAssetDisplaySymbol(selectedAsset)} receive address`} onClick={() => {
              void copyReceiveAddress();
            }}>
              <AssetLogo symbol={getAssetSymbol(selectedAsset)} asset={selectedAsset} size="sm" />
              <code>{shortenAddress(activeAddress)}</code>
              <Copy size={18} />
            </button>
            <p className="receive-warning">This address receives transfers only from same network.</p>
          </div>
          <button className="token-detail-buy-button" onClick={() => void shareReceiveAddress()}>
            Share
          </button>
          {message && <div className="toast-message"><Check size={15} /> {message}</div>}
        </main>
      )}

      {view === "earn" && (
        <main className="wallet-main earn-page">
          <ScreenHeader title="Earn" onBack={navigateBack} />
          <section className="earn-hero">
            <div className="earn-balance-label">
              <span>Earn balance</span>
              <button
                type="button"
                aria-label={showBalance ? "Hide earn balance" : "Show earn balance"}
                onClick={() => setShowBalance((visible) => !visible)}
              >
                {showBalance ? <Eye size={18} /> : <EyeOff size={18} />}
              </button>
            </div>
            <b>{showBalance ? formatUsd(earnBalanceUsd) : "••••"}</b>
            <small>{earnPositions.filter((position) => BigInt(position.principalBase) > 0n).length} active positions</small>
          </section>
          <div className="earn-feature-card">
            <div className="earn-feature-copy">
              <span>ULT EARN</span>
              <b>Earn on your terms</b>
              <p>APYs are fixed estimates. Rewards are paid only from available Ult reserves.</p>
            </div>
            <div className="earn-feature-coin" aria-hidden="true"><span>U</span></div>
          </div>

          <section className="earn-recommended">
            <div className="section-heading">
              <h2>Available pools</h2>
              <span className="earn-preview-badge">No lockup</span>
            </div>
            <div className="earn-recommended-grid">
              {earnPools.map((pool) => (
                <button
                  type="button"
                  className="earn-recommended-card"
                  key={pool.asset}
                  disabled={BigInt(pool.availableBase) === 0n}
                  onClick={() => openEarnDeposit(pool.asset)}
                  aria-label={`Deposit ${getAssetDisplaySymbol(pool.asset)} into earn pool`}
                >
                  <AssetMark asset={pool.asset} />
                  <span><b>{getAssetDisplaySymbol(pool.asset)}</b><small>{(pool.apyBps / 100).toFixed(2)}% APY</small></span>
                  <b>{(pool.apyBps / 100).toFixed(2)}%</b>
                </button>
              ))}
            </div>
          </section>

          <section className="earn-positions">
            <div className="section-heading"><h2>Your positions</h2></div>
            {earnStateLoading
              ? <p className="earn-loading" role="status">Loading pools and positions…</p>
              : earnPositions.length
                ? (
                  <div className="earn-pool-list">
                    {earnPositions.map((position) => (
                      <article className="earn-position-card" key={position.id}>
                        <div className="earn-position-heading">
                          <AssetMark asset={position.asset} />
                          <span className="asset-row-copy">
                            <b>{getAssetDisplaySymbol(position.asset)} position</b>
                            <small>{position.closedAt ? "Principal withdrawn" : "Flexible · no lockup"}</small>
                          </span>
                          <b className="earn-position-apy">{(position.apyBps / 100).toFixed(2)}%</b>
                        </div>
                        <div className="earn-position-values">
                          <span>Principal <b>{formatBase(position.principalBase, position.asset, 6)} {getAssetDisplaySymbol(position.asset)}</b></span>
                          <span>Accrued rewards <b>{formatBase(position.accruedRewardsBase, position.asset, 6)} {getAssetDisplaySymbol(position.asset)}</b></span>
                          <span>Available to claim <b>{formatBase(position.claimableBase, position.asset, 6)} {getAssetDisplaySymbol(position.asset)}</b></span>
                        </div>
                        <div className="earn-position-actions">
                          <button
                            type="button"
                            disabled={BigInt(position.principalBase) === 0n}
                            onClick={() => openEarnPositionAction(position, "WITHDRAW")}
                          >
                            Withdraw
                          </button>
                          <button
                            type="button"
                            disabled={BigInt(position.claimableBase) === 0n}
                            onClick={() => openEarnPositionAction(position, "CLAIM")}
                          >
                            Claim rewards
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )
                : <p className="earn-loading">No active positions yet. Choose a pool below to get started.</p>}
          </section>

          <label className="earn-search">
            <Search size={18} />
            <Input
              className="wallet-search-input"
              aria-label="Search earn pools"
              value={earnSearch}
              onChange={(event) => setEarnSearch(event.target.value)}
              placeholder="Token name, protocol name"
            />
          </label>
          <div className="earn-filter-row">
            {["All", "Stablecoins", "Staking"].map((filter) => (
              <button
                className={earnCategory === filter ? "filter-selected" : ""}
                key={filter}
                onClick={() => setEarnCategory(filter)}
                aria-pressed={earnCategory === filter}
              >
                {filter}
              </button>
            ))}
          </div>
          {earnPoolAssets.length ? (
            <div className="earn-pool-list">
              {earnPoolAssets.map((pool) => (
                <button
                  type="button"
                  className="earn-pool-row"
                  key={pool.asset}
                  disabled={BigInt(pool.availableBase) === 0n}
                  onClick={() => openEarnDeposit(pool.asset)}
                  aria-label={`Deposit ${getAssetDisplaySymbol(pool.asset)} into earn pool`}
                >
                  <AssetMark asset={pool.asset} />
                  <span className="asset-row-copy">
                    <b>{getAssetDisplaySymbol(pool.asset)}</b>
                    <small>{formatBase(pool.availableBase, pool.asset, 4)} {getAssetDisplaySymbol(pool.asset)} available · {formatBase(pool.tvlBase, pool.asset, 4)} deposited</small>
                  </span>
                  <span className="earn-pool-unavailable">{(pool.apyBps / 100).toFixed(2)}% APY</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="earn-pools-empty" role="status">
              <span className="earn-empty-icon"><ShieldCheck size={21} /></span>
              <h2>{earnStateLoading ? "Loading Earn" : earnSearch.trim() ? "No pools found" : `No pools available in ${earnCategory}`}</h2>
              <p>{earnStateError || (earnStateLoading ? "Loading pool liquidity and reward reserves." : "Try another category or search term.")}</p>
            </div>
          )}
        </main>
      )}

      {view === "support" && (
        <main className="support-page">
          <PageHeader
            title={<span className="support-header-copy"><b>Ult</b><small>The team can also help</small></span>}
            onBack={() => setView("home")}
            right={<button className="support-close" type="button" aria-label="Close support" onClick={() => setView("home")}><X size={24} /></button>}
            className="support-header"
          />
          <div className="support-intro">Ask us anything, or share your feedback.</div>
          {supportContext === "topup" && (
            <div className="support-topic" role="note">
              <b>Top up support</b>
              <span>Ask our team about adding funds. Chat messages never change your wallet balance.</span>
            </div>
          )}
          <div className="support-thread">
            {supportError && <p className="support-error" role="status">{supportError}</p>}
            {!supportConversation && !supportLoading && (
              <>
                <div className="support-message support-incoming">
                  <div className="support-incoming-bubble">
                    <div className="support-message-author">
                      <span className="support-brand-icon support-brand-icon-small"><Image src={appPath("/ult-flame-v2.svg")} alt="" width={22} height={22} unoptimized /></span>
                      <b>Ult</b>
                    </div>
                    <p>Thanks for reaching out! Please choose the topic of your inquiry:</p>
                  </div>
                </div>
                <div className="support-day-divider">{new Date().toLocaleDateString(undefined, { month: "2-digit", day: "2-digit", year: "numeric" })}</div>
              </>
            )}
            {supportConversation?.messages.map((item, index, messages) => {
              const date = new Date(item.createdAt);
              const dateLabel = date.toLocaleDateString(undefined, { month: "2-digit", day: "2-digit", year: "numeric" });
              const previousDate = index > 0
                ? new Date(messages[index - 1].createdAt).toLocaleDateString(undefined, { month: "2-digit", day: "2-digit", year: "numeric" })
                : null;
              return (
                <div className="support-message-group" key={item.id}>
                  {dateLabel !== previousDate && <div className="support-day-divider">{dateLabel}</div>}
                  <div className={`support-message ${item.senderRole === "USER" ? "support-outgoing" : "support-incoming"}`}>
                    {item.senderRole === "ADMIN" ? (
                      <div className="support-incoming-bubble">
                        <div className="support-message-author">
                          <span className="support-brand-icon support-brand-icon-small"><Image src={appPath("/ult-flame-v2.svg")} alt="" width={22} height={22} unoptimized /></span>
                          <b>Ult</b>
                        </div>
                        <p>{item.body}</p>
                        <small>{date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</small>
                      </div>
                    ) : (
                      <div className="support-outgoing-bubble">
                        <p>{item.body}</p>
                        <small>{date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}<CheckCheck size={14} aria-label="Sent" /></small>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {supportConversation && (
              <div className="support-live-status" role="status">
                <span className={supportLive ? "support-live-dot" : "support-offline-dot"} />
                {supportConversation.status === "CLOSED"
                  ? "Closed · send a message to reopen this chat"
                  : supportLive ? "Live updates connected" : "Reconnecting to support…"}
              </div>
            )}
            <div ref={supportMessagesEndRef} />
          </div>
          <div className="support-composer-dock">
            <form
              className="support-composer"
              onSubmit={(event) => void sendSupportMessage(event)}
            >
              <button className="support-attachment-disabled" type="button" aria-label="Attachments are not available" title="Attachments are not available" disabled><Paperclip size={20} /></button>
              <Input
                className="wallet-composer-input"
                value={supportInput}
                onChange={(event) => setSupportInput(event.target.value)}
                placeholder="Type a message…"
                maxLength={2000}
                disabled={supportSending || supportLoading}
              />
              <button
                className="send-message-button"
                type="submit"
                aria-label="Send message"
                disabled={!supportInput.trim() || supportSending || supportLoading}
              >
                <Send size={19} />
              </button>
            </form>
          </div>
        </main>
      )}

      {view === "swap" && (
        <main className="wallet-main swap-page">
          <div className="swap-page-header">
            <button
              className="swap-header-action"
              type="button"
              aria-label="Open advanced settings"
              onClick={() => setSwapAdvancedOpen(true)}
            >
              <SlidersHorizontal size={20} />
            </button>
            <h1>Swap</h1>
            <button className="swap-header-action" type="button" aria-label="Close swap" onClick={closeSwapPreview}>
              <X size={19} strokeWidth={3} />
            </button>
          </div>

          <section className="swap-pair-card" aria-label="Swap pair">
            <div className="swap-side">
              <div className="swap-side-meta">
                <span className="swap-network-label" aria-label="Ult Network ledger"><i />Ult Network</span>
                <button
                  type="button"
                  className="swap-max-button"
                  onClick={() => setSwapAmount(formatBase(
                    swapMaxInputBase,
                    swapFromAsset,
                    ASSET_DECIMALS[swapFromAsset],
                  ))}
                >
                  Max {formatBase(swapMaxInputBase, swapFromAsset)} {getAssetDisplaySymbol(swapFromAsset)}
                </button>
              </div>
              <div className="swap-main-row">
                <div className="swap-token-control">
                  <button
                    className="swap-token-trigger"
                    type="button"
                    aria-label={`Change token to swap from, currently ${getAssetDisplaySymbol(swapFromAsset)}`}
                    onClick={() => openSwapTokenPicker("from")}
                  >
                    <AssetLogo symbol={getAssetSymbol(swapFromAsset)} asset={swapFromAsset} size="sm" />
                    <span className="swap-token-symbol">{getAssetDisplaySymbol(swapFromAsset)}</span>
                    <ChevronDown size={16} />
                  </button>
                </div>
                <Input
                  className="swap-amount-input"
                  aria-label={`Amount to swap in ${getAssetDisplaySymbol(swapFromAsset)}`}
                  inputMode="decimal"
                  value={swapAmount}
                  onFocus={() => {
                    if (swapAmount === "0") setSwapAmount("");
                  }}
                  onBlur={() => {
                    if (!swapAmount) setSwapAmount("0");
                  }}
                  onChange={(event) => updateSwapAmount(event.target.value)}
                />
              </div>
            </div>
            <div className="swap-pair-divider" />
            <button
              className="swap-reverse-button"
              type="button"
              aria-label="Reverse swap tokens"
              disabled={!swapToAsset}
              onClick={reverseSwapAssets}
            >
              <ArrowDown size={18} strokeWidth={3} />
            </button>
            <div className="swap-side swap-side-destination">
              <div className="swap-side-meta">
                <span className="swap-network-label" aria-label="Ult Network ledger"><i />Ult Network</span>
              </div>
              <div className="swap-main-row">
                <div className="swap-token-control">
                  <button
                    className={`swap-token-trigger ${swapToAsset ? "" : "swap-token-unselected"}`}
                    type="button"
                    aria-label={swapToAsset ? `Change receive token, currently ${getAssetDisplaySymbol(swapToAsset)}` : "Select receive token"}
                    onClick={() => openSwapTokenPicker("to")}
                  >
                    {swapToAsset
                      ? <AssetLogo symbol={getAssetSymbol(swapToAsset)} asset={swapToAsset} size="sm" />
                      : <span className="swap-token-placeholder-mark" aria-hidden="true" />}
                    <span className="swap-token-symbol">{swapToAsset ? getAssetDisplaySymbol(swapToAsset) : "Select token"}</span>
                    <ChevronDown size={16} />
                  </button>
                </div>
                <Input
                  className="swap-amount-input swap-output-input"
                  aria-label={swapQuoteIsActive && swapQuote
                    ? `Quoted output in ${getAssetDisplaySymbol(swapQuote.toAsset)}`
                    : `Quoted output unavailable for ${swapToAsset ? getAssetDisplaySymbol(swapToAsset) : "unselected token"}`}
                  value={swapQuoteIsActive && swapQuote
                    ? formatBase(swapQuote.amountOutBase, swapQuote.toAsset, ASSET_DECIMALS[swapQuote.toAsset])
                    : swapToAsset ? "—" : "0"}
                  disabled
                  readOnly
                />
              </div>
            </div>
          </section>
          <p className="swap-rate-message" role="status">
            {swapError
              ? swapError
              : swapQuoteIsActive && swapQuote
                ? `Live quote · ${formatBase(swapQuote.amountInBase, swapQuote.fromAsset, ASSET_DECIMALS[swapQuote.fromAsset])} ${getAssetDisplaySymbol(swapQuote.fromAsset)} → ${formatBase(swapQuote.amountOutBase, swapQuote.toAsset, ASSET_DECIMALS[swapQuote.toAsset])} ${getAssetDisplaySymbol(swapQuote.toAsset)}`
                : swapQuote
                  ? "Quote expired · request a new quote"
                  : !swapAmountHasValue
                    ? "Enter an amount to request a quote"
                    : !swapToAsset
                      ? "Select a token to request a quote"
                      : "Request a fresh market quote"}
          </p>
          <p className="swap-availability-note">Swaps your balances against Ult liquidity using fresh market prices. This transaction is broadcast to a public chain.</p>
          {swapQuoteIsActive && swapQuote && (
            <section className="swap-quote-summary" aria-label="Swap quote details">
              <div><span>You swap</span><b>{formatBase(swapQuote.amountInBase, swapQuote.fromAsset, ASSET_DECIMALS[swapQuote.fromAsset])} {getAssetDisplaySymbol(swapQuote.fromAsset)}</b></div>
              <div><span>You receive</span><b>{formatBase(swapQuote.amountOutBase, swapQuote.toAsset, ASSET_DECIMALS[swapQuote.toAsset])} {getAssetDisplaySymbol(swapQuote.toAsset)}</b></div>
              <div><span>Swap fee ({(SWAP_FEE_BPS / 100).toFixed(2)}%)</span><b>{formatBase(swapQuote.feeBase, swapQuote.fromAsset, ASSET_DECIMALS[swapQuote.fromAsset])} {getAssetDisplaySymbol(swapQuote.fromAsset)}</b></div>
              <div><span>Total debit</span><b>{formatBase(
                (BigInt(swapQuote.amountInBase) + BigInt(swapQuote.feeBase)).toString(),
                swapQuote.fromAsset,
                ASSET_DECIMALS[swapQuote.fromAsset],
              )} {getAssetDisplaySymbol(swapQuote.fromAsset)}</b></div>
              <small>Quote valid until {new Date(swapQuote.expiresAt).toLocaleTimeString()}</small>
            </section>
          )}
          {swapConfirmOpen && swapQuoteIsActive && (
            <section className="swap-confirm-panel">
              <label className="field-label" htmlFor="swap-confirm-passcode">Confirm with your 6-digit passcode</label>
              <Input
                id="swap-confirm-passcode"
                className="wallet-input passcode-field"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={swapPasscode}
                onChange={(event) => {
                  setSwapPasscode(event.target.value.replace(/\D/g, ""));
                  setSwapError("");
                }}
              />
              <p>The {(SWAP_FEE_BPS / 100).toFixed(2)}% input fee is added to your debit and credited to the Ult fee collector.</p>
            </section>
          )}

          <button
            className="swap-review-button"
            type="button"
            disabled={
              busy ||
              swapQuoteLoading ||
              (!swapConfirmOpen && (!swapToAsset || !swapAmountHasValue)) ||
              (swapConfirmOpen && swapQuoteIsActive && !/^\d{6}$/.test(swapPasscode))
            }
            onClick={() => {
              if (swapConfirmOpen && swapQuoteIsActive) {
                void submitSwap();
              } else if (swapQuoteIsActive) {
                setSwapConfirmOpen(true);
                setSwapError("");
              } else {
                void requestSwapQuote();
              }
            }}
          >
            {busy
              ? "Signing swap…"
              : swapQuoteLoading
                ? "Getting quote…"
                : swapConfirmOpen && swapQuoteIsActive
                  ? "Confirm swap"
                  : swapQuoteIsActive
                    ? "Review swap"
                    : swapQuote
                      ? "Get new quote"
                      : "Get quote"}
          </button>
        </main>
      )}

      {view === "perps" && (
        <main className="wallet-main subpage-main perps-page">
          <div className="perps-toolbar">
            <button
              className="perps-pair-trigger"
              type="button"
              aria-label={`Select trading pair, ${perpsPairSymbol}-USD`}
              onClick={() => {
                setPerpsPairSearch("");
                setPerpsPairPickerOpen(true);
              }}
            >
              <AssetLogo symbol={perpsPairSymbol} size="sm" />
              <span>{perpsPairSymbol}-USD</span>
              <ChevronDown size={18} />
            </button>
            <button className="topup-button perps-topup-button" type="button" onClick={openTopUpSupport}>
              <Plus size={18} /> Top up
            </button>
          </div>
          <div className="perps-price-row">
            <strong>{selectedPerpsPair?.asset.priceUsd == null ? "—" : formatPerpsPrice(selectedPerpsPair.asset.priceUsd)}</strong>
            <span
              aria-label={selectedPerpsPair?.asset.change24h == null ? "24-hour change unavailable" : formatPerpsChange(selectedPerpsPair.asset.change24h)}
              className={`perps-change ${selectedPerpsPair?.asset.change24h == null ? "perps-change-neutral" : selectedPerpsPair.asset.change24h >= 0 ? "perps-change-positive" : "perps-change-negative"}`}
            >
              {selectedPerpsPair?.asset.change24h == null ? "—" : formatPerpsChange(selectedPerpsPair.asset.change24h)}
            </span>
          </div>
          <div className="perps-chart-tools">
            <div className="perps-timeframes" role="group" aria-label="Chart timeframe">
              {["1M", "5M", "15M", "1H", "4H", "1D"].map((timeframe) => (
                <button
                  type="button"
                  aria-pressed={perpsTimeframe === timeframe}
                  className={perpsTimeframe === timeframe ? "perps-timeframe-active" : ""}
                  key={timeframe}
                  onClick={() => setPerpsTimeframe(timeframe)}
                >
                  {timeframe}
                </button>
              ))}
            </div>
            <button
              className="perps-chart-mode"
              type="button"
              aria-label={perpsChartFilled ? "Show line chart" : "Show area chart"}
              onClick={() => setPerpsChartFilled((filled) => !filled)}
            >
              <ChartNoAxesCombined size={21} />
            </button>
          </div>
          <div className="perps-chart" aria-label={`Illustrative ${perpsTimeframe} chart for ${perpsPairSymbol}-USD`}>
            <svg viewBox="0 0 520 220" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="perpsChartFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#42d5eb" stopOpacity=".3" />
                  <stop offset="1" stopColor="#42d5eb" stopOpacity="0" />
                </linearGradient>
              </defs>
              {perpsChartFilled && (
                <path d="M0 125 L18 150 L35 142 L54 170 L73 163 L91 146 L109 158 L128 146 L146 175 L164 184 L183 189 L202 190 L221 187 L239 140 L258 115 L277 86 L295 95 L313 62 L331 57 L349 35 L367 38 L385 75 L403 47 L421 105 L439 139 L457 88 L475 142 L493 157 L510 120 L520 132 L520 220 L0 220 Z" fill="url(#perpsChartFill)" />
              )}
              <path d="M0 125 L18 150 L35 142 L54 170 L73 163 L91 146 L109 158 L128 146 L146 175 L164 184 L183 189 L202 190 L221 187 L239 140 L258 115 L277 86 L295 95 L313 62 L331 57 L349 35 L367 38 L385 75 L403 47 L421 105 L439 139 L457 88 L475 142 L493 157 L510 120 L520 132" fill="none" stroke="#42d5eb" strokeWidth="4" />
            </svg>
            <span className="perps-mark">Mark <b>{selectedPerpsPair?.asset.priceUsd == null ? "—" : formatPerpsPrice(selectedPerpsPair.asset.priceUsd)}</b></span>
          </div>
          <div className="perps-order-panel">
            <div className="perps-side-switch" role="group" aria-label="Position direction">
              <button
                type="button"
                aria-pressed={perpsSide === "long"}
                className={perpsSide === "long" ? "perps-side-active perps-side-long" : ""}
                onClick={() => setPerpsSide("long")}
              >
                <ArrowUpRight size={19} /> Long
              </button>
              <button
                type="button"
                aria-pressed={perpsSide === "short"}
                className={perpsSide === "short" ? "perps-side-active perps-side-short" : ""}
                onClick={() => setPerpsSide("short")}
              >
                <ArrowDownLeft size={19} /> Short
              </button>
            </div>
            <div className="perps-order-type">
              <span>Order type <CircleHelp size={13} /></span>
              <div role="group" aria-label="Order type">
                <button type="button" aria-pressed={perpsOrderType === "market"} onClick={() => setPerpsOrderType("market")}>Market</button>
                <button type="button" aria-pressed={perpsOrderType === "limit"} onClick={() => setPerpsOrderType("limit")}>Limit</button>
              </div>
            </div>
            <div className="perps-amount-row">
              <span className="perps-leverage">{selectedPerpsPairOption.leverage}</span>
              <Input
                className="perps-amount-input"
                aria-label="Order amount in USD"
                inputMode="decimal"
                value={perpsAmount}
                onChange={(event) => setPerpsAmount(event.target.value.replace(/[^\d.]/g, ""))}
                placeholder="Amount (USD)"
              />
            </div>
            <div className="perps-leverage-scale" role="img" aria-label="Leverage slider preview unavailable">
              <span />
              <i /><i /><i /><i />
            </div>
            <div className="perps-available-row">
              <span>Available</span>
              <button type="button" onClick={openTopUpSupport}>$0.00 <Plus size={16} /></button>
            </div>
            <button className="perps-tpsl-row" type="button" disabled>
              <span>TP/SL <CircleHelp size={13} /></span><span>— / —</span>
            </button>
            <button
              className="perps-preview-toggle"
              type="button"
              aria-expanded={perpsPreviewExpanded}
              onClick={() => setPerpsPreviewExpanded((expanded) => !expanded)}
            >
              <span>Order preview</span><ChevronDown size={19} />
            </button>
            {/* {perpsPreviewExpanded && (
              <p className="perps-preview-note">Order previews are; position execution is unavailable.</p>
            )} */}
            <div className="perps-actions">
              <button type="button" disabled>My trades (0)</button>
              <button className="perps-open-position" type="button" disabled>Open position</button>
            </div>
          </div>
        </main>
      )}

      <dialog
        ref={swapEntryDialogRef}
        className="swap-entry-dialog"
        aria-label="Swap menu"
        onClose={() => setSwapEntryOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setSwapEntryOpen(false);
        }}
      >
        <span className="swap-entry-handle" aria-hidden="true" />
        <button className="swap-entry-option" type="button" onClick={startSwapPreview}>
          <span>
            <b>Swap assets</b>
            <small>Trade against Ult liquidity</small>
          </span>
          <span className="swap-entry-icon" aria-hidden="true"><ArrowLeftRight size={18} /></span>
        </button>
        <button
          className="swap-entry-close"
          type="button"
          aria-label="Close swap menu"
          onClick={() => setSwapEntryOpen(false)}
        >
          <X size={18} strokeWidth={3} />
        </button>
      </dialog>

      <dialog
        ref={swapAdvancedDialogRef}
        className="swap-advanced-dialog"
        aria-labelledby="swap-advanced-title"
        onClose={() => setSwapAdvancedOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setSwapAdvancedOpen(false);
        }}
      >
        <div className="swap-advanced-header">
          <span aria-hidden="true" />
          <h2 id="swap-advanced-title">Advanced settings</h2>
          <button type="button" aria-label="Close advanced settings" onClick={() => setSwapAdvancedOpen(false)}>
            <X size={18} strokeWidth={3} />
          </button>
        </div>
        <div className="swap-advanced-body">
          <h3>Network fee</h3>
          <div className="swap-fee-notice" role="status">
            {swapToAsset ? "Public-chain fee applies to Ult swaps." : "Select a swap pair to review Ult pricing."}
          </div>
          <div className="swap-fee-options" role="group" aria-label="Fee priority preview">
            <button type="button" aria-pressed={swapFeeSpeed === "standard"} onClick={() => setSwapFeeSpeed("standard")}>
              <span className="swap-fee-choice"><i className="swap-fee-radio" />Standard<Leaf className="swap-fee-leaf" size={22} /></span>
              <span className="swap-fee-value"><b>None</b><small>Ult</small></span>
            </button>
            <button type="button" aria-pressed={swapFeeSpeed === "fast"} onClick={() => setSwapFeeSpeed("fast")}>
              <span className="swap-fee-choice"><i className="swap-fee-radio" />Fast<Timer className="swap-fee-timer" size={22} /></span>
              <span className="swap-fee-value"><b>None</b><small>Ult</small></span>
            </button>
            <button type="button" aria-pressed={swapFeeSpeed === "priority"} onClick={() => setSwapFeeSpeed("priority")}>
              <span className="swap-fee-choice"><i className="swap-fee-radio" />Priority<Rocket className="swap-fee-rocket" size={22} /></span>
              <span className="swap-fee-value"><b>None</b><small>Ult</small></span>
            </button>
          </div>
          <p className="swap-fee-disclaimer">Priority settings do affect Ult swaps. Public-chain fee is estimated or charged.</p>
        </div>
        <button className="swap-settings-save" type="button" onClick={() => setSwapAdvancedOpen(false)}>Save</button>
      </dialog>

      <dialog
        ref={tokenPickerDialogRef}
        className="swap-token-dialog"
        aria-labelledby="token-picker-dialog-title"
        onClose={() => setTokenPickerTarget(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setTokenPickerTarget(null);
        }}
      >
        <div className="swap-token-dialog-header">
          <h2 id="token-picker-dialog-title">Select a token</h2>
          <button type="button" aria-label="Close token selector" onClick={() => setTokenPickerTarget(null)}>
            <X size={20} />
          </button>
        </div>
        <label className="swap-token-search">
          <Search size={18} />
          <Input
            autoFocus
            className="swap-token-search-input"
            aria-label="Search tokens"
            value={tokenPickerSearch}
            onChange={(event) => setTokenPickerSearch(event.target.value)}
            placeholder="Search tokens"
          />
        </label>
        <h3 className="swap-token-section-title">
          {tokenPickerTarget === "detail" ? "All tokens" : tokenPickerTarget === "earn" ? "Earn pools" : "Wallet tokens"}
        </h3>
        {tokenPickerTarget === "swap-to" && (
          <p className="swap-token-liquidity-status" role="status">
            {swapLiquidityLoading
              ? "Checking treasury liquidity…"
              : swapLiquidityError
                ? swapLiquidityError
                : "Receive assets are selectable when the treasury has inventory."}
          </p>
        )}
        <ul className="swap-token-list">
          {filteredTokenPickerAssets.length ? filteredTokenPickerAssets.map((asset) => {
            const walletAsset = getAssetForMarketQuote(asset);
            const walletSupported = asset.walletSupported && walletAsset !== undefined;
            const earnPool = tokenPickerTarget === "earn" && walletAsset
              ? earnPools.find((pool) => pool.asset === walletAsset)
              : undefined;
            const earnPoolUnavailable = !earnPool || BigInt(earnPool.availableBase) === 0n;
            const sameAsOtherSwapAsset = tokenPickerTarget === "swap-from"
              ? walletAsset === swapToAsset
              : tokenPickerTarget === "swap-to" && walletAsset === swapFromAsset;
            const hasSwapOutputLiquidity = walletAsset !== undefined && swapLiquidityAssets.includes(walletAsset);
            const optionDisabled = tokenPickerTarget !== "detail" && (
              !walletSupported ||
              sameAsOtherSwapAsset ||
              (tokenPickerTarget === "earn" && earnPoolUnavailable) ||
              (tokenPickerTarget === "swap-to" && (swapLiquidityLoading || Boolean(swapLiquidityError) || !hasSwapOutputLiquidity))
            );
            return (
              <li key={asset.id}>
                <button className="swap-token-option" type="button" disabled={optionDisabled} onClick={() => selectTokenFromPicker(asset)}>
                  <AssetLogo symbol={asset.symbol} asset={walletAsset} size="sm" />
                  <span className="swap-token-option-copy">
                    <b>{walletAsset ? getAssetDisplaySymbol(walletAsset) : asset.symbol}</b>
                    <small>{asset.name}</small>
                  </span>
                  <span className="swap-token-option-balance">
                    {tokenPickerTarget === "earn" && walletSupported && walletAsset
                      ? (
                        <>
                          <b>{formatBase(balances[walletAsset], walletAsset)} {getAssetDisplaySymbol(walletAsset)}</b>
                          <small>{!earnPool ? "Pool unavailable" : earnPoolUnavailable ? "Pool at capacity" : "Pool available"}</small>
                        </>
                      )
                      : tokenPickerTarget === "swap-to" && walletSupported && walletAsset && !sameAsOtherSwapAsset
                      ? (
                        <>
                          <b>{formatBase(balances[walletAsset], walletAsset)} {getAssetDisplaySymbol(walletAsset)}</b>
                          <small>
                            {swapLiquidityLoading
                              ? "Checking liquidity"
                              : swapLiquidityError
                                ? "Liquidity unavailable"
                                : hasSwapOutputLiquidity
                                  ? "Liquidity available"
                                  : "No liquidity available"}
                          </small>
                        </>
                      )
                      : tokenPickerTarget !== "detail" && walletSupported && walletAsset && !sameAsOtherSwapAsset
                      ? (
                        <>
                          <b>{formatBase(balances[walletAsset], walletAsset)} {getAssetDisplaySymbol(walletAsset)}</b>
                          <small>Available</small>
                        </>
                      )
                      : sameAsOtherSwapAsset
                        ? <small>Already selected</small>
                        : (
                          <>
                            <b>{asset.priceUsd === null ? "Unavailable" : formatUsd(asset.priceUsd)}</b>
                            <MarketChange value={asset.change24h} />
                          </>
                        )}
                  </span>
                </button>
              </li>
            );
          }) : <li className="swap-token-empty">No tokens match your search.</li>}
        </ul>
      </dialog>

      <dialog
        ref={perpsPairDialogRef}
        className="perps-pair-dialog"
        aria-labelledby="perps-pair-dialog-title"
        onClose={() => setPerpsPairPickerOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setPerpsPairPickerOpen(false);
        }}
      >
        <div className="perps-pair-dialog-header">
          <h2 id="perps-pair-dialog-title">Select trading pair</h2>
          <button type="button" aria-label="Close pair selector" onClick={() => setPerpsPairPickerOpen(false)}><X size={21} /></button>
        </div>
        <label className="perps-pair-search">
          <Search size={20} />
          <Input
            autoFocus
            className="wallet-search-input"
            aria-label="Search pairs"
            value={perpsPairSearch}
            onChange={(event) => setPerpsPairSearch(event.target.value)}
            placeholder="Search pairs"
          />
        </label>
        <h3 className="perps-pair-section-title">Available pairs</h3>
        <ul className="perps-pair-list">
          {filteredPerpsPairs.length ? filteredPerpsPairs.map((pair) => (
            <li key={pair.symbol}>
              <button
                className="perps-pair-option"
                type="button"
                aria-pressed={perpsPairSymbol === pair.symbol}
                onClick={() => {
                  setPerpsPairSymbol(pair.symbol);
                  setPerpsPairPickerOpen(false);
                }}
              >
                <AssetLogo symbol={pair.symbol} size="sm" />
                <span className="perps-pair-option-name">
                  <b>{pair.symbol}-USD</b><small>{pair.leverage}</small>
                </span>
                <span className="perps-pair-option-value">
                  <b>{pair.asset.priceUsd === null ? "—" : formatPerpsPrice(pair.asset.priceUsd)}</b>
                  <small
                    aria-label={pair.asset.change24h == null ? "24-hour change unavailable" : formatPerpsChange(pair.asset.change24h)}
                    className={pair.asset.change24h == null ? "perps-change-neutral" : pair.asset.change24h >= 0 ? "perps-change-positive" : "perps-change-negative"}
                  >
                    {pair.asset.change24h == null ? "—" : formatPerpsChange(pair.asset.change24h)}
                  </small>
                </span>
              </button>
            </li>
          )) : <li className="perps-pair-empty">No matching pairs.</li>}
        </ul>
      </dialog>

      <dialog
        ref={earnDepositDialogRef}
        className="earn-deposit-dialog"
        aria-labelledby="earn-deposit-title"
        onClose={() => setEarnDepositAsset(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setEarnDepositAsset(null);
        }}
      >
        {earnDepositAsset && (
          <>
            <PageHeader
              title={`${earnAction === "DEPOSIT" ? "Deposit" : earnAction === "WITHDRAW" ? "Withdraw" : "Claim"} ${getAssetDisplaySymbol(earnDepositAsset)}`}
              titleId="earn-deposit-title"
              onBack={() => {
                if (earnConfirming) {
                  setEarnConfirming(false);
                  setEarnPasscode("");
                } else {
                  setEarnDepositAsset(null);
                }
              }}
              className="earn-deposit-header"
            />
            <section className="earn-deposit-balance" aria-label={`${getAssetDisplaySymbol(earnDepositAsset)} balance`}>
              <div className="earn-deposit-balance-heading">
                {earnAction === "DEPOSIT" ? (
                  <button
                    type="button"
                    className="earn-deposit-token-select"
                    aria-label={`Select Earn token, currently ${getAssetDisplaySymbol(earnDepositAsset)}`}
                    aria-haspopup="dialog"
                    aria-expanded={tokenPickerTarget === "earn"}
                    onClick={() => openTokenPicker("earn")}
                  >
                    <AssetMark asset={earnDepositAsset} size="sm" />
                    <ChevronDown size={14} aria-hidden="true" />
                  </button>
                ) : <AssetMark asset={earnDepositAsset} size="sm" />}
                <span>
                  <b>{earnAction === "DEPOSIT" ? "Wallet balance" : earnAction === "WITHDRAW" ? "Position principal" : "Claimable rewards"}</b>
                  <small>{earnAction === "DEPOSIT" ? "Available to deposit" : `${getAssetDisplaySymbol(earnDepositAsset)} · ${(selectedEarnPool?.apyBps ?? 0) / 100}% APY`}</small>
                </span>
                {earnAction === "DEPOSIT" && (
                  <span className="earn-deposit-apy">{(selectedEarnPool?.apyBps ?? 0) / 100}% <small>APY</small></span>
                )}
              </div>
              <div className="earn-deposit-balance-value">
                <strong>{earnDepositBalanceDisplay}</strong>
                <span>{getAssetDisplaySymbol(earnDepositAsset)}</span>
                {earnAction === "DEPOSIT" && <button
                  type="button"
                  className="earn-deposit-add"
                  onClick={() => {
                    setEarnDepositAsset(null);
                    openTopUpSupport();
                  }}
                >
                  Add {getAssetDisplaySymbol(earnDepositAsset)}
                </button>}
              </div>
            </section>

            <div className="earn-deposit-content">
              <div className="earn-deposit-amount">
                <span className="earn-deposit-amount-label">
                  {earnAction === "DEPOSIT" ? "Amount to deposit" : earnAction === "WITHDRAW" ? "Amount to withdraw" : "Amount to claim"}
                </span>
                <div className="earn-deposit-amount-line">
                  <strong>{earnDepositAmount || "0"}</strong>
                  <span>{getAssetDisplaySymbol(earnDepositAsset)}</span>
                </div>
                <div className="earn-deposit-accent-line" />
                <p>~ {earnDepositUsd ?? "—"} USD</p>
                {earnAction === "DEPOSIT" && (
                  <div className="earn-deposit-capacity">
                    <span>Pool capacity remaining</span>
                    <b>{selectedEarnPool ? formatBase(selectedEarnPool.availableBase, earnDepositAsset, 4) : "0"} {getAssetDisplaySymbol(earnDepositAsset)}</b>
                  </div>
                )}
              </div>
              <div className="earn-yearly-row">
                <span>{earnAction === "DEPOSIT" ? "Estimated yearly rewards" : earnAction === "WITHDRAW" ? "Est. yearly rewards" : "Rewards to claim"}</span>
                <span>
                  <b>{formatBase(
                    earnAction === "CLAIM" ? selectedEarnPosition?.claimableBase ?? "0" : earnAnnualEstimateBase,
                    earnDepositAsset,
                    4,
                  )} {getAssetDisplaySymbol(earnDepositAsset)}</b>
                  <small>{earnAction === "CLAIM" ? "Reserve-backed estimate" : `At ${(selectedEarnPool?.apyBps ?? 0) / 100}% APY`}</small>
                </span>
              </div>
            </div>

            <div className="earn-deposit-controls">
              {!earnConfirming && earnAction !== "CLAIM" && (
                <>
                  <div className="earn-deposit-tools">
                    <button type="button" onClick={() => setEarnDepositAmount("0")}>Clear</button>
                    <button
                      type="button"
                      onClick={() => setEarnDepositAmount(formatBase(earnMaximumBase, earnDepositAsset))}
                    >
                      Max. amount
                    </button>
                  </div>
                  <div className="numeric-keypad">
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "delete"].map((key) => (
                      <button
                        type="button"
                        key={key}
                        onClick={() => updateEarnDepositKey(key)}
                        aria-label={key === "delete" ? "Delete digit" : key === "," ? "Decimal separator" : key}
                      >
                        {key === "delete" ? <span className="backspace-glyph">⌫</span> : key}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {earnConfirming && (
                <div className="earn-confirmation">
                  <label className="field-label" htmlFor="earn-confirm-passcode">Confirm with your 6-digit passcode</label>
                  <Input
                    id="earn-confirm-passcode"
                    className="wallet-input passcode-field"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={earnPasscode}
                    onChange={(event) => {
                      setEarnPasscode(event.target.value.replace(/\D/g, ""));
                      setEarnActionError("");
                    }}
                  />
                </div>
              )}
              {earnActionError && <p className="earn-action-error" role="alert">{earnActionError}</p>}
              <button
                type="button"
                className="earn-deposit-submit"
                disabled={
                  earnActionLoading ||
                  (earnAction === "DEPOSIT" && (BigInt(earnMaximumBase) === 0n || (() => {
                    try {
                      return BigInt(amountToBase(earnDepositAmount, earnDepositAsset)) > BigInt(earnMaximumBase);
                    } catch {
                      return true;
                    }
                  })())) ||
                  (earnAction === "WITHDRAW" && BigInt(earnMaximumBase) === 0n) ||
                  (earnAction === "CLAIM" && BigInt(earnMaximumBase) === 0n) ||
                  (earnConfirming && !/^\d{6}$/.test(earnPasscode))
                }
                onClick={() => {
                  if (earnConfirming) void submitEarnAction();
                  else {
                    setEarnActionError("");
                    setEarnConfirming(true);
                  }
                }}
              >
                {earnActionLoading
                  ? "Processing…"
                  : earnConfirming
                    ? `${earnAction === "DEPOSIT" ? "Confirm deposit" : earnAction === "WITHDRAW" ? "Confirm withdrawal" : "Confirm claim"}`
                    : earnAction === "DEPOSIT"
                      ? "Review deposit"
                      : earnAction === "WITHDRAW"
                        ? "Review withdrawal"
                        : "Review reward claim"}
              </button>
            </div>
          </>
        )}
      </dialog>

      <dialog
        ref={settingsSheetDialogRef}
        className="settings-sheet-dialog"
        aria-labelledby="settings-sheet-title"
        onClose={() => {
          setSettingsSheet(null);
          setWalletMenuId(null);
          setDeleteWalletId(null);
          setRenameWalletId(null);
          setWalletNameDraft("");
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            setSettingsSheet(null);
            setWalletMenuId(null);
            setDeleteWalletId(null);
            setRenameWalletId(null);
            setWalletNameDraft("");
          }
        }}
      >
        <div className="settings-sheet-header">
          <h2 id="settings-sheet-title">
            {settingsSheet === "wallets" ? "Wallets" :
              settingsSheet === "recovery" ? "Recovery phrase" :
              settingsSheet === "export" ? "Export keystore" :
                settingsSheet === "passcode" ? "Change passcode" : "Public handle"}
          </h2>
          <button type="button" aria-label="Close settings" onClick={() => { setSettingsSheet(null); setWalletMenuId(null); setDeleteWalletId(null); setRenameWalletId(null); setWalletNameDraft(""); }}><X size={21} /></button>
        </div>
        {settingsSheet === "wallets" && (
          <div className="settings-sheet-content wallet-selection-sheet">
            <div className="wallet-selection-list">
              {localWalletRecords.length === 0 && (
                <p className="wallet-selection-empty">No saved wallets on this device.</p>
              )}
              {localWalletRecords.map((record) => (
                <div className={`wallet-selection-row${record.id === selectedLocalWalletId ? " is-selected" : ""}`} key={record.id}>
                  <button type="button" className="wallet-selection-main" onClick={() => void switchLocalWallet(record)}>
                    <span className="wallet-selection-mark"><Image src={appPath("/ult-flame-v2.svg")} alt="" width={28} height={28} unoptimized /></span>
                    <span className="wallet-selection-copy"><b>{record.name}</b><small>Multi-chain wallet</small></span>
                  </button>
                  <button
                    type="button"
                    className="wallet-selection-menu"
                    aria-label={`Wallet options for ${record.name}`}
                    aria-expanded={walletMenuId === record.id}
                    onClick={() => {
                      setDeleteWalletId(null);
                      setRenameWalletId(null);
                      setWalletNameDraft("");
                      setWalletMenuId((current) => current === record.id ? null : record.id);
                    }}
                  >
                    <MoreHorizontal size={19} />
                  </button>
                  {record.id === selectedLocalWalletId && <span className="wallet-selection-check" aria-label="Selected wallet"><Check size={19} /></span>}
                  {walletMenuId === record.id && (
                    <div className="wallet-selection-menu-actions">
                      <button
                        type="button"
                        onClick={() => {
                          setWalletMenuId(null);
                          setDeleteWalletId(null);
                          setRenameWalletId(record.id);
                          setWalletNameDraft(record.name);
                        }}
                      >
                        Rename wallet
                      </button>
                      <button
                        type="button"
                        className="wallet-selection-menu-delete"
                        onClick={() => {
                          setWalletMenuId(null);
                          setRenameWalletId(null);
                          setDeleteWalletId(record.id);
                        }}
                      >
                        Delete wallet
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {renameWalletId && (
              <div className="wallet-rename-editor" role="group" aria-label="Rename wallet">
                <Input
                  className="wallet-input"
                  aria-label="Wallet name"
                  maxLength={32}
                  value={walletNameDraft}
                  onChange={(event) => setWalletNameDraft(event.target.value)}
                />
                <div>
                  <button type="button" className="outline-button" onClick={() => { setRenameWalletId(null); setWalletNameDraft(""); }}>Cancel</button>
                  <button type="button" className="primary-button" disabled={!walletNameDraft.trim()} onClick={() => void saveWalletName()}>Save name</button>
                </div>
              </div>
            )}
            {deleteWalletId && (
              <div className="wallet-delete-confirm" role="alertdialog" aria-label="Delete saved wallet">
                <b>Delete this wallet from this browser?</b>
                <p>This removes the local encrypted backup. Keep your recovery phrase if you may want to restore it later.</p>
                <div>
                  <button type="button" className="outline-button" onClick={() => setDeleteWalletId(null)}>Cancel</button>
                  <button type="button" className="danger-outline" onClick={() => void confirmDeleteLocalWallet()}>Delete wallet</button>
                </div>
              </div>
            )}
            <button type="button" className="wallet-add-button" onClick={() => void startAddingWallet()}>
              <Plus size={22} /> Add new wallet
            </button>
          </div>
        )}
        {settingsSheet === "recovery" && (
          !revealedMnemonic ? (
            <div className="settings-sheet-content">
              <p>Enter the passcode for this saved wallet.</p>
              <Input className="wallet-input" inputMode="numeric" maxLength={6} type="password" value={revealPasscode} onChange={(event) => setRevealPasscode(event.target.value.replace(/\D/g, ""))} placeholder="6-digit passcode" />
              <button className="primary-button" onClick={() => void revealRecoveryPhrase()}>Reveal phrase</button>
            </div>
          ) : (
            <div className="settings-sheet-content revealed-phrase">
              <div className="reveal-heading"><b>Recovery phrase</b><button type="button" className="text-button" onClick={async () => { await navigator.clipboard.writeText(revealedMnemonic); setMessage("Recovery phrase copied."); }}><Copy size={16} /> Copy</button></div>
              <div className="revealed-words">{revealedMnemonic.split(" ").map((word, index) => <span key={`${word}-${index}`}><small>{index + 1}</small>{word}</span>)}</div>
            </div>
          )
        )}
        {settingsSheet === "export" && (
          <div className="settings-sheet-content">
            <p>Enter your passcode to export the encrypted keystore file.</p>
            <Input className="wallet-input" inputMode="numeric" maxLength={6} type="password" value={exportPasscode} onChange={(event) => setExportPasscode(event.target.value.replace(/\D/g, ""))} placeholder="6-digit passcode" />
            <button className="primary-button" onClick={() => void exportEncryptedKeystore()}>Export keystore</button>
          </div>
        )}
        {settingsSheet === "passcode" && (
          <div className="settings-sheet-content">
            <p>Enter your current passcode.</p>
            <Input className="wallet-input" inputMode="numeric" maxLength={6} type="password" value={currentPasscode} onChange={(event) => setCurrentPasscode(event.target.value.replace(/\D/g, ""))} placeholder="Current passcode" />
            <Input className="wallet-input" inputMode="numeric" maxLength={6} type="password" value={newPasscode} onChange={(event) => setNewPasscode(event.target.value.replace(/\D/g, ""))} placeholder="New passcode" />
            <Input className="wallet-input" inputMode="numeric" maxLength={6} type="password" value={confirmPasscode} onChange={(event) => setConfirmPasscode(event.target.value.replace(/\D/g, ""))} placeholder="Confirm new passcode" />
            <button className="primary-button" onClick={() => void updatePasscode()}>Save passcode</button>
          </div>
        )}
        {settingsSheet === "handle" && (
          <div className="settings-sheet-content">
            <p>Enter your wallet display name.</p>
            <Input id="public-handle-sheet" className="wallet-input" value={handle} onChange={(event) => setHandle(event.target.value)} placeholder="Choose a handle" />
            <button className="primary-button" onClick={() => { void setProfileHandle(); setSettingsSheet(null); }}>Save handle</button>
          </div>
        )}
      </dialog>

      {view === "asset" && (
        renderTokenDetail({
          symbol: selectedAsset,
          name: ASSET_NAMES[selectedAsset],
          priceUsd: prices[selectedAsset],
          change24h: priceChanges[selectedAsset],
          walletAsset: selectedAsset,
          quoteLabel: marketSourceLabel,
          onBack: () => setView("home"),
        })
      )}

      {view !== "swap" && view !== "asset" && view !== "market-asset" && view !== "receive" && view !== "token-management" && view !== "activity" && view !== "earn" && view !== "support" && view !== "send-address" && view !== "send-amount" && view !== "send-review" && (
      <footer className="bottom-dock">
        {view !== "perps" && (
          <div
            className="floating-search"
            onClick={openGlobalSearch}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                openGlobalSearch();
              }
            }}
          >
            <Search size={19} /><span>Search for anything…</span><kbd>⌘ K</kbd>
          </div>
        )}
        <nav className="main-navigation" aria-label="Main navigation">
          <div className="bottom-nav">
            {TABS.map(({ id, label, Icon }) => (
              <button
                className={`bottom-nav-item ${view === id || id === "asset" && view === "perps" || id === "swap" && swapEntryOpen ? "nav-active" : ""}`}
                key={id}
                onClick={() => navigateTab(id)}
              >
                <Icon size={21} strokeWidth={2.1} /><span>{label}</span>
              </button>
            ))}
          </div>
          <button
            className={`bottom-nav-item assets-nav-item ${view === "wallet" ? "nav-active" : ""}`}
            onClick={() => navigateTab(ASSETS_TAB.id)}
          >
            <ASSETS_TAB.Icon size={21} strokeWidth={2.1} /><span>{ASSETS_TAB.label}</span>
          </button>
        </nav>
      </footer>
      )}

      {message && !["send-address", "send-amount", "send-review", "settings", "receive"].includes(view) && (
        <div className={`toast-message ${message.toLowerCase().includes("failed") || message.toLowerCase().includes("error") ? "toast-error" : ""}`}>
          {message}
          <button aria-label="Dismiss message" onClick={() => setMessage("")}><X size={14} /></button>
        </div>
      )}
      </div>
    </AssetLogoProvider>
  );
}

function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="settings-group">
      <h2>{title}</h2>
      <div className="settings-card">{children}</div>
    </section>
  );
}

function ReviewLine({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div className={`review-line ${strong ? "review-line-strong" : ""}`}><span>{label}</span><b>{value}</b></div>;
}
