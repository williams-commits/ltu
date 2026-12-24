import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileCode2 } from "lucide-react";
import { PageHeader } from "@/components/headers";
import { AssetLogo } from "@/components/asset-logo";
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

function formatTime(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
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
    ? null
    : formatAssetAmount(transaction.valueBase, transaction.chain);
  const timestamp = formatTime(transaction.timestamp);
  const heading = transaction.chain === "SOL" ? "Signature details" : "Transaction details";
  const heightLabel = profile?.heightLabel ?? "Block height";

  return (
    <main className="wallet-main subpage-main explorer-page">
      <PageHeader title={heading} onBack="/terminal" />
      <section className="explorer-detail-intro">
        <AssetLogo symbol={transaction.chain} size="md" />
        <div className="explorer-detail-identity">
          <div>
            <span className="section-eyebrow"><FileCode2 size={16} /> {detail.networkName} · Public transaction</span>
            {amount && <h2>{amount}</h2>}
          </div>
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
              {transaction.from && <div><span>Fee payer</span><code>{transaction.from}</code></div>}
              {details.chain === "SOL" && details.accountKeys.length > 0 && (
                <div><span>Accounts</span><strong>{details.accountKeys.length.toLocaleString()}</strong></div>
              )}
            </>
          ) : (
            <>
              {transaction.from
                ? <div><span>From</span><code>{transaction.from}</code></div>
                : transaction.coinbase && <div><span>From</span><strong>Mining reward</strong></div>}
              {transaction.to
                ? <div><span>To</span><code>{transaction.to}</code></div>
                : transaction.chain === "ETH" && <div><span>To</span><strong>Contract creation</strong></div>}
            </>
          )}
          {transaction.valueBase !== null && <div><span>{transaction.chain === "BTC" ? "Total output value" : "Value"}</span><strong>{formatAssetAmount(transaction.valueBase, transaction.chain)}</strong></div>}
          {transaction.feeBase !== null && (
            <div><span>Transaction fee</span><strong>{formatAssetAmount(transaction.feeBase, transaction.chain)}</strong></div>
          )}
          {transaction.gasUsedBase !== null && <div><span>Gas used</span><strong>{BigInt(transaction.gasUsedBase).toLocaleString()}</strong></div>}
          {transaction.blockHeight > 0 && (
            <div><span>{heightLabel}</span><strong>#{transaction.blockHeight.toLocaleString()}</strong></div>
          )}
          {transaction.blockHeight === 0 && transaction.status === "pending" && (
            <div><span>{heightLabel}</span><strong>Pending</strong></div>
          )}
          {detail.blockHash && <div><span>Block hash</span><code>{detail.blockHash}</code></div>}
          {profile?.supportsConfirmations && transaction.confirmations !== null && (
            <div><span>Confirmations</span><strong>{transaction.confirmations.toLocaleString()}</strong></div>
          )}
          {transaction.inputCount !== null && <div><span>Inputs</span><strong>{transaction.inputCount.toLocaleString()}</strong></div>}
          {transaction.outputCount !== null && <div><span>Outputs</span><strong>{transaction.outputCount.toLocaleString()}</strong></div>}
          {timestamp && <div><span>Timestamp</span><strong>{timestamp}</strong></div>}
        </CardContent>
      </Card>

      {details.chain === "BTC" && (
        <>
          {details.inputs.some((input) => input.coinbase || input.address !== null || input.valueBase !== null) && (
            <Card className="explorer-detail-card">
              <CardHeader><CardTitle>Inputs</CardTitle><CardDescription>Previous outputs spent by this transaction.</CardDescription></CardHeader>
              <CardContent className="explorer-detail-rows">
                {details.inputs
                  .filter((input) => input.coinbase || input.address !== null || input.valueBase !== null)
                  .map((input, index) => {
                    const values = [
                      input.address,
                      input.valueBase === null ? null : formatAssetAmount(input.valueBase, "BTC"),
                    ].filter((value): value is string => value !== null);
                    return (
                      <div key={`${index}:${input.address ?? "coinbase"}`}>
                        <span>{input.coinbase ? "Coinbase input" : `Input ${index + 1}`}</span>
                        {values.length > 0 && <code>{values.join(" · ")}</code>}
                      </div>
                    );
                  })}
              </CardContent>
            </Card>
          )}
          {details.outputs.length > 0 && (
            <Card className="explorer-detail-card">
              <CardHeader><CardTitle>Outputs</CardTitle><CardDescription>UTXOs created by this transaction.</CardDescription></CardHeader>
              <CardContent className="explorer-detail-rows">
                {details.outputs.map((output, index) => (
                  <div key={`${index}:${output.address ?? "script"}`}>
                    <span>Output {index + 1}</span>
                    <code>
                      {[output.address, formatAssetAmount(output.valueBase, "BTC")]
                        .filter((value): value is string => value !== null)
                        .join(" · ")}
                    </code>
                  </div>
                ))}
                {details.size !== null && <div><span>Size</span><strong>{details.size.toLocaleString()} bytes</strong></div>}
                {details.weight !== null && <div><span>Weight</span><strong>{details.weight.toLocaleString()} WU</strong></div>}
              </CardContent>
            </Card>
          )}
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
          <CardTitle>Transaction details could not be loaded</CardTitle>
          <CardDescription>{providerError ?? "Try again later."}</CardDescription>
        </CardHeader>
        <CardContent><Button asChild variant="secondary"><Link href="/terminal"><ArrowLeft size={16} />Back to Explorer</Link></Button></CardContent>
      </Card>
    </main>
  );
}
