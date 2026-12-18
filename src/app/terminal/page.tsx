"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Blocks, ExternalLink, RefreshCw, Search, Activity } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, NoCard, NoCardHeader, CardContent, CardDescription, CardHeader, CardTitle, NoCardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ASSET_DECIMALS } from "@/lib/constants";
import { PageHeader } from "@/components/headers";
import { AssetLogo } from "@/components/asset-logo";

type ExplorerTransaction = {
  simHash: string;
  type: string;
  from: string;
  to: string;
  asset: string;
  amountBase: string;
  feeBase: string;
  status: "PENDING" | "CONFIRMED" | "FAILED";
  confirmations: number;
  blockHeight: number | null;
  createdAt: string;
};
type ExplorerBlock = {
  id: string;
  chain: string;
  height: number;
  hash: string;
  ts: string;
  transactionCount: number;
};
type ExplorerData = {
  transactions: ExplorerTransaction[];
  blocks: ExplorerBlock[];
  stats: {
    totalTransactions: number;
    matchingTransactions: number;
    totalBlocks: number;
    pending: number;
    confirmed: number;
    failed: number;
    chainHeights: { chain: string; height: number }[];
  };
  page: number;
  pageSize: number;
  totalPages: number;
};

function short(value: string) {
  if (value === "ADMIN_TREASURY") return "Admin treasury";
  if (value === "FAUCET_TREASURY") return "Faucet treasury";
  if (value === "GENESIS") return "Genesis";
  if (value === "TREASURY") return "Treasury";
  return value.length > 22 ? `${value.slice(0, 10)}…${value.slice(-8)}` : value;
}

function formatAmount(value: string, asset: string) {
  if (!/^-?\d+$/.test(value) || !(asset in ASSET_DECIMALS)) return `${value} base units`;
  const decimals = ASSET_DECIMALS[asset as keyof typeof ASSET_DECIMALS];
  const amount = BigInt(value);
  const scale = 10n ** BigInt(decimals);
  const absolute = amount < 0n ? -amount : amount;
  const whole = (absolute / scale).toLocaleString("en-US");
  const fraction = (absolute % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${amount < 0n ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""} ${asset}`;
}

function formatTimestamp(value: string) {
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function statusVariant(status: ExplorerTransaction["status"]) {
  return status === "CONFIRMED" ? "success" : status === "FAILED" ? "danger" : "default";
}

function displayTransactionType(type: string) {
  if (type === "ADMIN_SEND") return "Received";
  if (type === "TRANSFER") return "Transfer";
  return type.replaceAll("_", " ").toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

export default function TerminalPage() {
  const [data, setData] = useState<ExplorerData | null>(null);
  const [query, setQuery] = useState("");
  const [chain, setChain] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const params = new URLSearchParams({ page: String(page) });
    if (query) params.set("q", query);
    if (chain !== "all") params.set("chain", chain);
    if (status !== "all") params.set("status", status);
    try {
      const response = await fetch(`/api/explorer/overview?${params}`, { cache: "no-store", signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Explorer data could not be loaded.");
      setData(result as ExplorerData);
      setError("");
      setLastUpdated(new Date());
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setError(reason instanceof Error ? reason.message : "Explorer data could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [chain, page, query, status]);

  useEffect(() => {
    const controller = new AbortController();
    const initialRequest = window.setTimeout(() => void refresh(controller.signal), 0);
    const timer = window.setInterval(() => void refresh(controller.signal), 5_000);
    return () => {
      window.clearTimeout(initialRequest);
      window.clearInterval(timer);
      controller.abort();
    };
  }, [refresh]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    const formData = new FormData(event.currentTarget);
    setQuery(String(formData.get("q") ?? "").trim());
  }

  return (
    <main className="wallet-main subpage-main explorer-page">
      <PageHeader
        title="ULT Explorer"
        onBack="/"
        right={<Button variant="ghost" size="icon" aria-label="Refresh explorer" onClick={() => void refresh()}><RefreshCw size={17} /></Button>}
        className="explorer-screen-header"
      />

      <section className="explorer-intro">
        <div>
          <span className="section-eyebrow"><Blocks size={16} /> ULT NETWORK</span>
          <h2>ULT Explorer</h2>
          <p>Browse network blocks and wallet activity.</p>
        </div>
        <Badge className="explorer-live-badge" variant="muted"><span className="network-dot" /> Live · 5 sec</Badge>
      </section>

      {data && (
        <section className="explorer-stats" aria-label="Explorer statistics">
          {[
            ["Transactions", data.stats.totalTransactions.toLocaleString()],
            ["Blocks", data.stats.totalBlocks.toLocaleString()],
            ["Confirmed", data.stats.confirmed.toLocaleString()],
            ["Pending", data.stats.pending.toLocaleString()],
          ].map(([label, value]) => (
            <Card className="explorer-stat" key={label}>
              <CardContent><small>{label}</small><strong>{value}</strong></CardContent>
            </Card>
          ))}
        </section>
      )}

      <section className="explorer-chain-heights" aria-label="Latest chain heights">
        <div className="explorer-height-list">
          {data?.stats.chainHeights.map(({ chain: name, height }) => (
            <span key={name}><i />{name}<b>#{height.toLocaleString()}</b></span>
          ))}
        </div>
        <span className="explorer-updated flex items-center gap-2"><Activity size={13} />{lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString()}` : "Connecting…"}</span>
      </section>

      <div className="explorer-columns">
        <NoCard className="explorer-block-card h-full">
          <NoCardHeader className="explorer-block-header">
            <CardTitle>Latest blocks</CardTitle>
            <CardDescription>Recent ledger blocks across supported asset networks</CardDescription>
          </NoCardHeader>
          <NoCardContent className="explorer-block-list" aria-label="Latest ledger blocks, scroll horizontally for more" tabIndex={0}>
            {data?.blocks.map((block) => (
              <article className="explorer-block-row" key={block.id}>
                <AssetLogo symbol={block.chain} size="sm" />
                <div className="explorer-block-copy">
                  <strong>{block.chain} <span>#{block.height.toLocaleString()}</span></strong>
                  <code title={block.hash}>{block.hash}</code>
                  <small>{formatTimestamp(block.ts)} · {block.transactionCount} tx</small>
                </div>
              </article>
            ))}
            {loading && !data && <p className="explorer-empty">Loading block data…</p>}
            {!loading && data?.blocks.length === 0 && <p className="explorer-empty">No blocks have been produced yet.</p>}
          </NoCardContent>
        </NoCard>

        <Card className="explorer-transactions-card">
          <CardHeader className="explorer-tx-header">
            <div className="explorer-card-heading">
              <div><CardTitle>Transactions</CardTitle><CardDescription>Search hashes or wallet addresses · {data?.stats.matchingTransactions ?? 0} matching</CardDescription></div>
              <Badge variant="muted">Ult Network</Badge>
            </div>
            <form className="explorer-search" onKeyUpCapture={submitSearch}>
              <label className="explorer-search-input"><Search size={16} /><Input name="q" defaultValue={query} placeholder="Transaction hash or address" aria-label="Search transaction hashes or addresses" /></label>
              <Select value={chain} onValueChange={(value) => { setChain(value); setPage(1); }}>
                <SelectTrigger aria-label="Filter by chain"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All chains</SelectItem>
                  <SelectItem value="ETH">Ethereum</SelectItem>
                  <SelectItem value="BTC">Bitcoin</SelectItem>
                  <SelectItem value="SOL">Solana</SelectItem>
                  <SelectItem value="CRO">Cronos</SelectItem>
                </SelectContent>
              </Select>
              <Select value={status} onValueChange={(value) => { setStatus(value); setPage(1); }}>
                <SelectTrigger aria-label="Filter by status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="PENDING">Pending</SelectItem>
                  <SelectItem value="CONFIRMED">Confirmed</SelectItem>
                  <SelectItem value="FAILED">Failed</SelectItem>
                </SelectContent>
              </Select>
              <Button type="submit" size="sm"><Search size={14} />Search</Button>
            </form>
          </CardHeader>
          <CardContent className="explorer-tx-list">
            {error && <p className="explorer-error" role="alert">{error}</p>}
            {data?.transactions.map((transaction) => (
              <Link className="explorer-tx-row" href={`/terminal/tx/${encodeURIComponent(transaction.simHash)}`} key={transaction.simHash}>
                <AssetLogo symbol={transaction.asset} size="sm" />
                <div className="explorer-tx-main">
                  <div className="explorer-tx-topline">
                    <strong>{displayTransactionType(transaction.type)}</strong>
                    <Badge variant={statusVariant(transaction.status)}>{transaction.status}</Badge>
                  </div>
                  <code title={transaction.simHash}>{transaction.simHash}</code>
                  <span>{short(transaction.from)} <ArrowRight size={12} /> {short(transaction.to)}</span>
                  <small>{formatTimestamp(transaction.createdAt)} · {transaction.blockHeight ? `#${transaction.blockHeight}` : "Awaiting block"} · {transaction.confirmations} conf.</small>
                </div>
                <div className="explorer-tx-amount"><strong>{formatAmount(transaction.amountBase, transaction.asset)}</strong></div>
                <ExternalLink className="explorer-open-icon" size={15} />
              </Link>
            ))}
            {loading && !data && <p className="explorer-empty">Loading transactions…</p>}
            {data && data.transactions.length === 0 && <p className="explorer-empty">No transactions match these filters.</p>}
          </CardContent>
          {data && (
            <div className="explorer-pagination">
              <span>Page {data.page} of {data.totalPages}</span>
              <div>
                <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ArrowLeft size={14} />Previous</Button>
                <Button variant="secondary" size="sm" disabled={page >= data.totalPages} onClick={() => setPage((value) => Math.min(data.totalPages, value + 1))}>Next<ArrowRight size={14} /></Button>
              </div>
            </div>
          )}
        </Card>
      </div>
      <p className="explorer-disclaimer">ULT NETWORK · This blockchain is an ULT Explorer Blockchain, and on-chain transaction hash.</p>
    </main>
  );
}
