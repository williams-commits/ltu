import Link from "next/link";
import { ArrowLeft, FileCode2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { ASSET_DECIMALS, NETWORK } from "@/lib/constants";
import { PageHeader } from "@/components/headers";

export const instant = false;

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

function labelAddress(value: string) {
  if (value === "ADMIN_TREASURY") return "";
  if (value === "FAUCET_TREASURY") return "Faucet treasury";
  if (value === "GENESIS") return "Genesis";
  if (value === "TREASURY") return "Treasury";
  return value;
}

function labelAccountKind(kind: string) {
  return kind.toLowerCase().replaceAll("_", " ").replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

export default async function TransactionPage({ params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  const transaction = await prisma.transaction.findUnique({
    where: { simHash: hash },
    include: { entries: { include: { account: { select: { kind: true } } } } },
  });
  if (!transaction) {
    return (
      <main className="wallet-main subpage-main explorer-page">
        <PageHeader title="Transaction details" onBack="/terminal" />
        <Button asChild variant="ghost"><Link href="/terminal"><ArrowLeft size={16} />Back to explorer</Link></Button>
        <Card className="explorer-not-found"><CardHeader><CardTitle>Transaction not found</CardTitle><CardDescription>The hash is not present on Ult Network.</CardDescription></CardHeader></Card>
      </main>
    );
  }
  const signedPayload = JSON.parse(transaction.signedPayload) as Record<string, unknown>;
  const displayPayload = {
    ...signedPayload,
    ...(signedPayload.network === NETWORK ? { network: "ult-network" } : {}),
  };
  const chain = transaction.asset === "USDC" ? "ETH" : transaction.asset;
  const transactionType = transaction.type === "ADMIN_SEND"
    ? "Received"
    : transaction.type === "TRANSFER"
      ? "Transfer"
      : transaction.type.replaceAll("_", " ").toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
  const block = transaction.blockHeight === null ? null : await prisma.simBlock.findUnique({
    where: { chain_height: { chain: chain as "ETH" | "CRO" | "BTC" | "SOL", height: transaction.blockHeight } },
  });

  return (
    <main className="wallet-main subpage-main explorer-page">
      <PageHeader title="Transaction details" onBack="/" />

      <section className="explorer-detail-intro">
        <div>
          <span className="section-eyebrow"><FileCode2 size={16} /> {chain} · {transactionType}</span>
          <h2>{formatAmount(transaction.amountBase, transaction.asset)}</h2>
        </div>
        <Badge variant={transaction.status === "CONFIRMED" ? "success" : transaction.status === "FAILED" ? "danger" : "default"}>{transaction.status}</Badge>
      </section>

      <Card className="explorer-detail-card">
        <CardHeader><CardTitle>Transaction overview</CardTitle><CardDescription>Recorded on Ult Network.</CardDescription></CardHeader>
        <CardContent className="explorer-detail-rows">
          <div><span>Transaction hash</span><code>{transaction.simHash}</code></div>
          <div><span>From</span><code>{labelAddress(transaction.from)}</code></div>
          <div><span>To</span><code>{labelAddress(transaction.to)}</code></div>
          <div><span>Asset</span><strong>{transaction.asset}</strong></div>
          <div><span>Amount</span><strong>{formatAmount(transaction.amountBase, transaction.asset)}</strong></div>
          <div><span>Fee</span><strong>{formatAmount(transaction.feeBase, transaction.asset)}</strong></div>
          <div><span>Nonce</span><strong>{transaction.nonce}</strong></div>
          <div><span>Confirmations</span><strong>{transaction.confirmations}</strong></div>
          <div><span>Block</span><strong>{block ? `#${block.height}` : "Not assigned"}</strong></div>
          {block && <div><span>Block hash</span><code>{block.hash}</code></div>}
          <div><span>Timestamp</span><strong>{transaction.ts.toLocaleString()}</strong></div>
        </CardContent>
      </Card>

      <Card className="explorer-detail-card">
        <CardHeader><CardTitle>Signed payload</CardTitle><CardDescription>Human-readable fields used by the ledger signature.</CardDescription></CardHeader>
        <CardContent>
          <pre className="explorer-payload">{JSON.stringify(displayPayload, null, 2)}</pre>
          <details className="explorer-signature">
            <summary>Show signature</summary>
            <code>{transaction.signature}</code>
          </details>
        </CardContent>
      </Card>

      <Card className="explorer-detail-card">
        <CardHeader><CardTitle>Journal entries</CardTitle><CardDescription>Balanced account movements for this transaction.</CardDescription></CardHeader>
        <CardContent className="explorer-detail-rows">
          {transaction.entries.map((entry) => (
            <div key={entry.id}>
              <span>{labelAccountKind(entry.account.kind)} · {entry.asset}</span>
              <strong>{formatAmount(entry.amountBase, entry.asset)}</strong>
            </div>
          ))}
        </CardContent>
      </Card>

      <Button asChild variant="secondary"><Link href="/terminal"><ArrowLeft size={16} />Return to explorer</Link></Button>
      <p className="explorer-disclaimer">Ult Network · This blockchain is an Ult Explorer Blockchain, and on-chain transaction hash.</p>
    </main>
  );
}
