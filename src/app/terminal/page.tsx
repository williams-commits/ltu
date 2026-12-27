"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Blocks, Search } from "lucide-react";
import { AssetLogo } from "@/components/asset-logo";
import { PageHeader } from "@/components/headers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatAssetAmount } from "@/lib/format-asset-amount";
import { getExplorerChainForAsset, getExplorerNetwork } from "@/lib/explorer-networks";
import { getExplorerPagination } from "@/lib/explorer-pagination";
import type { LiveExplorerSnapshot, LiveExplorerTransaction } from "@/lib/explorer-live-types";
import { getAssetDisplaySymbol, getAssetSymbol, isAsset } from "@/lib/asset-metadata";
import { appPath } from "@/lib/app-path";
import { LivePublicExplorer } from "./live-public-explorer";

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

type ExplorerData = {
  transactions: ExplorerTransaction[];
  stats: { matchingTransactions: number };
  page: number;
  pageSize: number;
};

type ExplorerRow =
  | { source: "public"; transaction: LiveExplorerTransaction; timestamp: string | null }
  | { source: "wallet"; transaction: ExplorerTransaction; timestamp: string };

function short(value: string) {
  if (value === "ADMIN_TREASURY") return "Admin treasury";
  if (value === "FAUCET_TREASURY") return "Faucet treasury";
  if (value === "GENESIS") return "Genesis";
  if (value === "TREASURY") return "Treasury";
  return value.length > 22 ? `${value.slice(0, 10)}…${value.slice(-8)}` : value;
}

function formatTimestamp(value: string | null): string | null {
  if (!value) return null;
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return null;
  return timestamp.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function walletStatusVariant(status: ExplorerTransaction["status"]) {
  return status === "CONFIRMED" ? "success" : status === "FAILED" ? "danger" : "default";
}

function publicStatusVariant(status: LiveExplorerTransaction["status"]) {
  return status === "success" || status === "finalized"
    ? "success"
    : status === "failed"
      ? "danger"
      : "default";
}

function publicStatusLabel(status: LiveExplorerTransaction["status"]) {
  if (status === "success") return "Success";
  if (status === "failed") return "Failed";
  if (status === "finalized") return "Finalized";
  if (status === "pending") return "Pending";
  return "Confirmed";
}

function walletTransactionLabel(type: string, networkName: string) {
  if (type === "SWAP") return `${networkName} transaction`;
  if (type === "EARN_DEPOSIT") return `${networkName} transaction`;
  if (type === "EARN_WITHDRAW") return `${networkName} transaction`;
  if (type === "EARN_REWARD") return `${networkName} transaction`;
  if (["ADMIN_SEND", "TRANSFER", "FAUCET", "RECEIVE"].includes(type)) {
    return `${networkName} transaction`;
  }
  return type.replaceAll("_", " ").toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

function walletFeeLabel(networkName: string): string {
  switch (networkName) {
    case "BTC":
      return "Output value";
    case "SOL":
      return "";
    case "ETH":
    case "CRO":
    case "USDC":
      return "Value";
    default:
      return "Amount";
  }
}

function walletTitleLabel(networkName: string): string {
  switch (networkName) {
    case "Bitcoin":
      return "Transaction ID (TxID) · Public chain";
    case "Solana":
      return "Signature · Public chain";
    default:
      return "Transaction hash · Public chain";
  }
}

function walletFeeBaseLabel(feeBase: string, networkName: string): string {
  switch (networkName) {
    case "SOL":
      return "";
    case "ETH":
    case "CRO":
    case "USDC":
    case "BTC":
      return formatAssetAmount(feeBase, networkName);
    default:
      return formatAssetAmount(feeBase, networkName);
  }
}

function publicTransactionType(transaction: LiveExplorerTransaction) {
  if (transaction.chain === "BTC") return transaction.coinbase ? "Mining reward" : "Bitcoin transaction";
  if (transaction.chain === "ETH") return transaction.to ? "Ethereum transaction" : "Contract creation";
  return "Solana transaction";
}

function publicTransactionDescription(transaction: LiveExplorerTransaction) {
  if (transaction.chain === "BTC") {
    const counts = [
      transaction.inputCount === null ? null : `${transaction.inputCount} inputs`,
      transaction.outputCount === null ? null : `${transaction.outputCount} outputs`,
    ].filter((count): count is string => count !== null);
    return counts.length > 0 ? counts.join(" · ") : null;
  }
  if (transaction.chain === "ETH") {
    const sender = transaction.from ? short(transaction.from) : null;
    const recipient = transaction.to ? short(transaction.to) : "Contract creation";
    return <>{sender}{sender && <ArrowRight size={12} />}{recipient}</>;
  }
  return transaction.from ? `Fee payer ${short(transaction.from)}` : null;
}

function publicTransactionValue(transaction: LiveExplorerTransaction) {
  if (transaction.valueBase !== null) {
    const label = transaction.chain === "BTC" ? "Output value" : "Value";
    return { label, value: formatAssetAmount(transaction.valueBase, transaction.chain) };
  }
  if (transaction.feeBase !== null) {
    return { label: "Fee", value: formatAssetAmount(transaction.feeBase, transaction.chain) };
  }
  return null;
}

function isPublicStatusMatch(status: string, transactionStatus: LiveExplorerTransaction["status"]) {
  if (status === "all") return true;
  if (status === "PENDING") return transactionStatus === "pending";
  if (status === "FAILED") return transactionStatus === "failed";
  return ["success", "confirmed", "finalized"].includes(transactionStatus);
}

export default function TerminalPage() {
  const [data, setData] = useState<ExplorerData | null>(null);
  const [publicTransactions, setPublicTransactions] = useState<LiveExplorerTransaction[]>([]);
  const [query, setQuery] = useState("");
  const [chain, setChain] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const params = new URLSearchParams({ page: String(page) });
    if (query) params.set("q", query);
    if (chain !== "all") params.set("chain", chain);
    if (status !== "all") params.set("status", status);
    try {
      const response = await fetch(appPath(`/api/explorer/overview?${params}`), { cache: "no-store", signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Explorer data could not be loaded.");
      setData(result as ExplorerData);
      setError("");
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

  const handleSnapshotChange = useCallback((snapshot: LiveExplorerSnapshot) => {
    setPublicTransactions(
      snapshot.networks
        .filter((network) => network.status !== "unavailable")
        .flatMap((network) => network.transactions),
    );
  }, []);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    const formData = new FormData(event.currentTarget);
    setQuery(String(formData.get("q") ?? "").trim());
  }

  const matchingPublicTransactions = publicTransactions.filter((transaction) => {
    if (chain !== "all" && transaction.chain !== chain) return false;
    if (!isPublicStatusMatch(status, transaction.status)) return false;
    const normalizedQuery = query.toLowerCase();
    if (!normalizedQuery) return true;
    return [transaction.id, transaction.from, transaction.to]
      .some((value) => value?.toLowerCase().includes(normalizedQuery));
  });

  const rows: ExplorerRow[] = [
    ...matchingPublicTransactions.map((transaction) => ({
      source: "public" as const,
      transaction,
      timestamp: transaction.timestamp,
    })),
    ...(data?.transactions ?? []).map((transaction) => ({
      source: "wallet" as const,
      transaction,
      timestamp: transaction.createdAt,
    })),
  ].sort((left, right) => {
    const leftTime = left.timestamp ? Date.parse(left.timestamp) : 0;
    const rightTime = right.timestamp ? Date.parse(right.timestamp) : 0;
    if (leftTime !== rightTime) return rightTime - leftTime;
    const leftId = left.source === "public"
      ? `${left.transaction.chain}:${left.transaction.id}`
      : left.transaction.simHash;
    const rightId = right.source === "public"
      ? `${right.transaction.chain}:${right.transaction.id}`
      : right.transaction.simHash;
    return leftId.localeCompare(rightId);
  });
  const pageSize = data?.pageSize ?? 10;
  const pagination = getExplorerPagination(
    matchingPublicTransactions.length + (data?.stats.matchingTransactions ?? 0),
    page,
    pageSize,
  );
  const visibleRows = rows.slice(pagination.start, pagination.end);

  return (
    <main className="wallet-main subpage-main explorer-page">
      <PageHeader title="Ult Explorer" onBack="/" className="explorer-screen-header" />

      <section className="explorer-intro">
        <div>
          <span className="section-eyebrow"><Blocks size={16} /> PUBLIC MAINNET EXPLORER</span>
          <h2>Live blockchain data</h2>
          <p>Bitcoin, Ethereum, and Solana mainnet records.</p>
        </div>
        <Badge className="explorer-live-badge" variant="muted"><span className="network-dot" /> Public mainnet</Badge>
      </section>
      {/* <p className="explorer-source-note">
        Wallet activity is simulated and is not broadcast to public networks.
      </p> */}

      <LivePublicExplorer onSnapshotChange={handleSnapshotChange} />

      <Card className="explorer-transactions-card explorer-unified-transactions">
        <CardHeader className="explorer-tx-header">
          <div className="explorer-card-heading">
            <div>
              <CardTitle>Explorer activity</CardTitle>
              <CardDescription>
                {matchingPublicTransactions.length + (data?.stats.matchingTransactions ?? 0)} latest blockchain transactions
              </CardDescription>
            </div>
            <Badge variant="muted">Public mainnet</Badge>
          </div>
          <form className="explorer-search" onKeyUpCapture={submitSearch}>
            <label className="explorer-search-input">
              <Search size={16} />
              <Input
                name="q"
                defaultValue={query}
                placeholder="Transaction hash, TxID, signature, or wallet address"
                aria-label="Search public-chain and wallet transactions"
              />
            </label>
            <Select value={chain} onValueChange={(value) => { setChain(value); setPage(1); }}>
              <SelectTrigger aria-label="Filter by network"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All networks</SelectItem>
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
                <SelectItem value="CONFIRMED">Success / confirmed</SelectItem>
                <SelectItem value="FAILED">Failed</SelectItem>
              </SelectContent>
            </Select>
            <Button type="submit" size="default"><Search size={14} />Search</Button>
          </form>
        </CardHeader>
        <CardContent className="explorer-tx-list">
          {error && <p className="explorer-error" role="alert">{error}</p>}
          {visibleRows.map((row) => {
            if (row.source === "public") {
              const transaction = row.transaction;
              const profile = getExplorerNetwork(transaction.chain);
              const value = publicTransactionValue(transaction);
              const description = publicTransactionDescription(transaction);
              const timestamp = formatTimestamp(transaction.timestamp);
              const block = transaction.blockHeight > 0
                ? `Block/slot #${transaction.blockHeight.toLocaleString()}`
                : null;
              const publicMetadata = [timestamp, block].filter((item): item is string => item !== null);
              const detailsPath = `/terminal/tx/public/${transaction.chain}/${encodeURIComponent(transaction.id)}`;
              return (
                <Link className="explorer-tx-row" href={detailsPath} key={`public:${transaction.chain}:${transaction.id}`}>
                  <AssetLogo symbol={transaction.chain} size="sm" />
                  <div className="explorer-tx-main">
                    <div className="explorer-tx-topline">
                      <strong>{publicTransactionType(transaction)}</strong>
                      <Badge variant={publicStatusVariant(transaction.status)}>{publicStatusLabel(transaction.status)}</Badge>
                    </div>
                    <small className="explorer-tx-id-label">{profile?.transactionIdLabel ?? "Transaction ID"} · Public chain</small>
                    <code title={transaction.id}>{transaction.id}</code>
                    <span>
                      <b>{profile?.name ?? transaction.chain}</b>
                      {description && <> · {description}</>}
                    </span>
                    {publicMetadata.length > 0 && <small>{publicMetadata.join(" · ")}</small>}
                  </div>
                  {value && (
                    <div className="explorer-tx-amount">
                      <strong>{value.value}</strong>
                      <small>{value.label}</small>
                      {transaction.valueBase !== null && transaction.feeBase !== null && (
                        <small>Fee {formatAssetAmount(transaction.feeBase, transaction.chain)}</small>
                      )}
                    </div>
                  )}
                  <ArrowRight className="explorer-open-icon" size={15} />
                </Link>
              );
            }

            const transaction = row.transaction;
            const profile = getExplorerNetwork(getExplorerChainForAsset(transaction.asset) ?? "");
            const networkName = profile?.name ?? getAssetDisplaySymbol(transaction.asset);
            const timestamp = formatTimestamp(transaction.createdAt);
            const block = transaction.blockHeight === null
              ? null
              : `Block/slot #${transaction.blockHeight.toLocaleString()}`;
            const walletMetadata = [timestamp, block].filter((item): item is string => item !== null);
            return (
              <Link className="explorer-tx-row" href={`/terminal/tx/${encodeURIComponent(transaction.simHash)}`} key={`wallet:${transaction.simHash}`}>
                <AssetLogo
                  symbol={getAssetSymbol(transaction.asset)}
                  asset={isAsset(transaction.asset) ? transaction.asset : undefined}
                  size="sm"
                />
                <div className="explorer-tx-main">
                  <div className="explorer-tx-topline">
                    <strong>{walletTransactionLabel(transaction.type, networkName)}</strong>
                    <Badge variant={walletStatusVariant(transaction.status)}>
                      {transaction.status === "CONFIRMED" ? "Success" : transaction.status === "PENDING" ? "Pending" : "Failed"}
                    </Badge>
                  </div>
                  <small className="explorer-tx-id-label">{walletTitleLabel(networkName)}</small>
                  <code title={transaction.simHash}>{transaction.simHash}</code>
                  <span><b>{networkName}</b> · {short(transaction.from)} <ArrowRight size={12} /> {short(transaction.to)}</span>
                  {walletMetadata.length > 0 && <small>{walletMetadata.join(" · ")}</small>}
                </div>
                <div className="explorer-tx-amount">
                  <strong>{formatAssetAmount(transaction.amountBase, transaction.asset)}</strong>
                  <small>{walletFeeLabel(transaction.asset)}</small>
                  {transaction.amountBase !== null && transaction.feeBase !== null && (
                      <small>Fee {walletFeeBaseLabel(transaction.feeBase, transaction.asset)}</small>
                    )}
                </div>
                <ArrowRight className="explorer-open-icon" size={15} />
              </Link>
            );
          })}
          {loading && !data && <p className="explorer-empty">Loading wallet activity…</p>}
          {!loading && visibleRows.length === 0 && <p className="explorer-empty">No public-chain or wallet transactions match these filters.</p>}
        </CardContent>
        {data && (
          <div className="explorer-pagination">
            <span>Explorer activity · page {pagination.page} of {pagination.totalPages} · {pageSize} per page</span>
            <div>
              <Button variant="secondary" size="sm" disabled={pagination.page <= 1} onClick={() => setPage(pagination.page - 1)}><ArrowLeft size={14} />Previous</Button>
              <Button variant="secondary" size="sm" disabled={pagination.page >= pagination.totalPages} onClick={() => setPage(pagination.page + 1)}>Next<ArrowRight size={14} /></Button>
            </div>
          </div>
        )}
      </Card>

      <p className="explorer-disclaimer">&copy; 2026 Ult Wallet · All Rights Reserved.</p>
    </main>
  );
}
