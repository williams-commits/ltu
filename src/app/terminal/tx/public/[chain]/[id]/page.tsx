import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, FileCode2 } from "lucide-react";
import { PageHeader } from "@/components/headers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatAssetAmount } from "@/lib/format-asset-amount";
import { getExplorerNetwork } from "@/lib/explorer-networks";
import type { LiveExplorerTransactionDetail } from "@/lib/explorer-live-types";
import {
  getPublicExplorerTransaction,
  ProviderFailure,
  PublicTransactionNotFound,
} from "@/lib/server/explorer-live";

export const instant = false;

function formatTime(value: string | null) {
  if (!value) return "Unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : date.toLocaleString();
}

function transactionStatusLabel(status: LiveExplorerTransactionDetail["transaction"]["status"]) {
  if (status === "success") return "Success";
  if (status === "failed") return "Failed";
  if (status === "pending") return "Pending";
  if (status === "finalized") return "Finalized";
  return "Confirmed";
}

function transactionStatusVariant(status: LiveExplorerTransactionDetail["transaction"]["status"]) {
  return status === "success" || status === "finalized"
    ? "success"
    : status === "failed"
      ? "danger"
      : "default";
}

function PublicTransactionView({ detail }: { detail: LiveExplorerTransactionDetail }) {
  const { transaction, details } = detail;
  const profile = getExplorerNetwork(transaction.chain);
  const amount = transaction.valueBase === null
    ? transaction.chain === "SOL" ? "Solana signature" : "Value unavailable"
    : formatAssetAmount(transaction.valueBase, transaction.chain);
  const heading = transaction.chain === "SOL" ? "Signature details" : "Transaction details";
  const heightLabel = profile?.heightLabel ?? "Block height";

  return (
    <main className="wallet-main subpage-main explorer-page">
      <PageHeader title={heading} onBack="/terminal" />
      <section className="explorer-detail-intro">
        <div>
          <span className="section-eyebrow"><FileCode2 size={16} /> {detail.networkName} · Public transaction</span>
          <h2>{amount}</h2>
        </div>
        <Badge variant={transactionStatusVariant(transaction.status)}>{transactionStatusLabel(transaction.status)}</Badge>
      </section>

      <Card className="explorer-detail-card">
        <CardHeader>
          <CardTitle>Transaction overview</CardTitle>
          <CardDescription>Live {detail.networkName} data from {detail.source}.</CardDescription>
        </CardHeader>
        <CardContent className="explorer-detail-rows">
          <div><span>{profile?.transactionIdLabel ?? "Transaction ID"}</span><code>{transaction.id}</code></div>
          <div><span>Network</span><strong>{detail.networkName}</strong></div>
          {transaction.chain === "SOL" ? (
            <>
              <div><span>Fee payer</span><code>{transaction.from ?? "Unavailable"}</code></div>
              <div><span>Accounts</span><strong>{details.chain === "SOL" ? details.accountKeys.length.toLocaleString() : "Unavailable"}</strong></div>
            </>
          ) : (
            <>
              <div><span>From</span><code>{transaction.from ?? (transaction.coinbase ? "Mining reward" : "Unavailable")}</code></div>
              <div><span>To</span><code>{transaction.to ?? (transaction.chain === "ETH" ? "Contract creation" : "Address unavailable")}</code></div>
            </>
          )}
          {transaction.valueBase !== null && <div><span>{transaction.chain === "BTC" ? "Total output value" : "Value"}</span><strong>{formatAssetAmount(transaction.valueBase, transaction.chain)}</strong></div>}
          <div><span>Transaction fee</span><strong>{transaction.feeBase === null ? "Unavailable" : formatAssetAmount(transaction.feeBase, transaction.chain)}</strong></div>
          {transaction.gasUsedBase !== null && <div><span>Gas used</span><strong>{BigInt(transaction.gasUsedBase).toLocaleString()}</strong></div>}
          <div><span>{heightLabel}</span><strong>{transaction.blockHeight > 0 ? `#${transaction.blockHeight.toLocaleString()}` : "Pending"}</strong></div>
          {detail.blockHash && <div><span>Block hash</span><code>{detail.blockHash}</code></div>}
          {profile?.supportsConfirmations && transaction.confirmations !== null && (
            <div><span>Confirmations</span><strong>{transaction.confirmations.toLocaleString()}</strong></div>
          )}
          {transaction.inputCount !== null && <div><span>Inputs</span><strong>{transaction.inputCount.toLocaleString()}</strong></div>}
          {transaction.outputCount !== null && <div><span>Outputs</span><strong>{transaction.outputCount.toLocaleString()}</strong></div>}
          <div><span>Timestamp</span><strong>{formatTime(transaction.timestamp)}</strong></div>
        </CardContent>
      </Card>
      {/* {profile && (
        <Button asChild variant="outline">
          <a href={profile.transactionUrl(transaction.id)} target="_blank" rel="noreferrer">
            Open in {profile.name} explorer <ExternalLink size={15} />
          </a>
        </Button>
      )} */}

      {details.chain === "BTC" && (
        <>
          <Card className="explorer-detail-card">
            <CardHeader><CardTitle>Inputs</CardTitle><CardDescription>Previous outputs spent by this transaction.</CardDescription></CardHeader>
            <CardContent className="explorer-detail-rows">
              {details.inputs.map((input, index) => (
                <div key={`${index}:${input.address ?? "coinbase"}`}>
                  <span>{input.coinbase ? "Coinbase input" : `Input ${index + 1}`}</span>
                  <code>{input.address ?? "Address unavailable"} · {input.valueBase === null ? "Value unavailable" : formatAssetAmount(input.valueBase, "BTC")}</code>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card className="explorer-detail-card">
            <CardHeader><CardTitle>Outputs</CardTitle><CardDescription>UTXOs created by this transaction.</CardDescription></CardHeader>
            <CardContent className="explorer-detail-rows">
              {details.outputs.map((output, index) => (
                <div key={`${index}:${output.address ?? "script"}`}>
                  <span>Output {index + 1}</span>
                  <code>{output.address ?? "Script address unavailable"} · {formatAssetAmount(output.valueBase, "BTC")}</code>
                </div>
              ))}
              {details.size !== null && <div><span>Size</span><strong>{details.size.toLocaleString()} bytes</strong></div>}
              {details.weight !== null && <div><span>Weight</span><strong>{details.weight.toLocaleString()} WU</strong></div>}
            </CardContent>
          </Card>
        </>
      )}

      {details.chain === "ETH" && (
        <Card className="explorer-detail-card">
          <CardHeader><CardTitle>Execution details</CardTitle><CardDescription>Ethereum transaction envelope and receipt data.</CardDescription></CardHeader>
          <CardContent className="explorer-detail-rows">
            <div><span>Nonce</span><strong>{BigInt(details.nonce).toLocaleString()}</strong></div>
            <div><span>Gas limit</span><strong>{BigInt(details.gasLimitBase).toLocaleString()}</strong></div>
            <div><span>Gas price</span><strong>{formatAssetAmount(details.gasPriceBase, "ETH")}</strong></div>
            <div><span>Event logs</span><strong>{details.logCount.toLocaleString()}</strong></div>
            {details.contractAddress && <div><span>Created contract</span><code>{details.contractAddress}</code></div>}
            <div className="explorer-detail-full-row">
              <span>Input data</span>
              <code className="explorer-public-input-data">{details.inputData || "0x"}</code>
            </div>
          </CardContent>
        </Card>
      )}

      {details.chain === "SOL" && (
        <>
          <Card className="explorer-detail-card">
            <CardHeader><CardTitle>Solana execution</CardTitle><CardDescription>Finalized transaction metadata and account keys.</CardDescription></CardHeader>
            <CardContent className="explorer-detail-rows">
              <div><span>Instructions</span><strong>{details.instructionCount.toLocaleString()}</strong></div>
              {details.executionError && <div><span>Execution error</span><code>{details.executionError}</code></div>}
              {details.accountKeys.map((key, index) => (
                <div key={`${index}:${key}`}><span>{index === 0 ? "Fee payer" : `Account ${index}`}</span><code>{key}</code></div>
              ))}
            </CardContent>
          </Card>
          {details.logs.length > 0 && (
            <Card className="explorer-detail-card">
              <CardHeader><CardTitle>Program logs</CardTitle></CardHeader>
              <CardContent><pre className="explorer-payload">{details.logs.join("\n")}</pre></CardContent>
            </Card>
          )}
        </>
      )}

      <Button asChild variant="secondary"><Link href="/terminal"><ArrowLeft size={16} />Return to Explorer</Link></Button>
      <p className="explorer-disclaimer">&copy; 2026 Ult Wallet · All Rights Reserved.</p>
    </main>
  );
}

export default async function PublicTransactionPage({
  params,
}: {
  params: Promise<{ chain: string; id: string }>;
}) {
  const { chain, id } = await params;
  let detail: LiveExplorerTransactionDetail | null = null;
  let providerError: string | null = null;
  try {
    detail = await getPublicExplorerTransaction(chain, id);
  } catch (error) {
    if (error instanceof PublicTransactionNotFound) notFound();
    if (!(error instanceof ProviderFailure)) throw error;
    providerError = error.message;
  }

  if (detail) return <PublicTransactionView detail={detail} />;

  return (
    <main className="wallet-main subpage-main explorer-page">
      <PageHeader title="Transaction details" onBack="/terminal" />
      <Card className="explorer-not-found">
        <CardHeader>
          <CardTitle>Public transaction data unavailable</CardTitle>
          <CardDescription>{providerError}</CardDescription>
        </CardHeader>
        <CardContent><Button asChild variant="secondary"><Link href="/terminal"><ArrowLeft size={16} />Back to Explorer</Link></Button></CardContent>
      </Card>
    </main>
  );
}
