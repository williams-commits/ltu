import Link from "next/link";
import { ArrowLeft, FileCode2 } from "lucide-react";
import { AssetLogo } from "@/components/asset-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { ASSET_METADATA, getAssetDisplaySymbol, getAssetSymbol } from "@/lib/asset-metadata";
import { getExplorerChainForAsset, getExplorerNetwork } from "@/lib/explorer-networks";
import { formatAssetAmount } from "@/lib/format-asset-amount";
import { PageHeader } from "@/components/headers";
import { parseProtocolTransactionData, type ProtocolTransactionData } from "@/lib/protocol-transactions";

export const instant = false;

function labelAddress(value: string): string {
  if (value === "ADMIN_TREASURY") return "Owner treasury";
  if (value === "FAUCET_TREASURY") return "Faucet treasury";
  if (value === "GENESIS") return "Genesis";
  if (value === "TREASURY") return "Treasury";
  return value;
}

function valueFlowLabel(kind: string, amountBase: string) {
  if (kind === "FEE_COLLECTOR") return "Fee";
  if (kind === "GENESIS_SUPPLY") return "Supply";
  if (kind === "USER") return BigInt(amountBase) < 0n ? "Sender" : "Recipient";
  if (kind === "ADMIN_TREASURY" || kind === "FAUCET_TREASURY") {
    return BigInt(amountBase) < 0n ? "Sender" : "Treasury";
  }
  return "Account";
}

function ProtocolDetails({ data, simulatedHeight, asset }: {
  data: ProtocolTransactionData;
  simulatedHeight: number | null;
  asset: keyof typeof ASSET_METADATA;
}) {
  if (data.format === "bitcoin-esplora-v1") {
    return (
      <Card className="explorer-detail-card">
        <CardHeader><CardTitle>Bitcoin transaction details</CardTitle><CardDescription>Bitcoin transaction · This transaction was broadcast to the public network</CardDescription></CardHeader>
        <CardContent className="explorer-detail-rows">
          <div><span>Transaction ID (TxID)</span><code>{data.txid}</code></div>
          <div><span>Version / locktime</span><strong>{data.version} / {data.locktime}</strong></div>
          <div><span>Fee </span><strong>{formatAssetAmount(data.fee, "BTC")}</strong></div>
          <div><span>Virtual size / weight</span><strong>{data.size} vB / {data.weight} WU (estimated)</strong></div>
          {data.vin.map((input, index) => (
            <div key={`${input.txid}:${input.vout}`}>
              <span>Input {index} · {input.txid.slice(0, 12)}…:{input.vout}</span>
              <strong>{input.prevout.scriptpubkey_address} · {formatAssetAmount(String(input.prevout.value), "BTC")}</strong>
            </div>
          ))}
          {data.vout.map((output, index) => (
            <div key={`${output.scriptpubkey_address}:${index}`}>
              <span>Output {index} · {output.scriptpubkey_type}</span>
              <strong>{output.scriptpubkey_address} · {formatAssetAmount(String(output.value), "BTC")}</strong>
            </div>
          ))}
        </CardContent>
      </Card>
    );
  }

  if (data.format === "evm-etherscan-v1") {
    const token = data.assetKind === "token";
    const transferRecipient = data.receipt.logs[0]?.topics[2];
    return (
      <Card className="explorer-detail-card">
        <CardHeader>
          <CardTitle>{token ? `${data.tokenStandard} token transfer` : `${data.chain === "CRO" ? "Cronos" : "Ethereum"} transaction details`}</CardTitle>
          <CardDescription>{data.chain === "CRO" ? "Cronos" : "Ethereum"} transaction · This transaction was broadcast to the public network</CardDescription>
        </CardHeader>
        <CardContent className="explorer-detail-rows">
          <div><span>Transaction hash</span><code>{data.transactionHash}</code></div>
          <div><span>Chain ID / type</span><strong>{data.chainId} / {data.type}</strong></div>
          <div><span>Nonce</span><strong>{data.nonce}</strong></div>
          <div><span>From</span><code>{data.from}</code></div>
          <div><span>{token ? "Contract" : "To"}</span><code>{data.to}</code></div>
          {token && transferRecipient && <div><span>Token recipient</span><code>{displayAddressFromTransfer(transferRecipient)}</code></div>}
          {token && <div><span>Token</span><strong>{data.asset} · {data.tokenStandard}</strong></div>}
          {token && data.receipt.logs[0] && <div><span>Transfer amount</span><strong>{formatAssetAmount(BigInt(data.receipt.logs[0].data).toString(), asset)}</strong></div>}
          <div><span>Value</span><strong>{token ? "0 native coin (token transfer)" : formatAssetAmount(BigInt(data.value).toString(), asset)}</strong></div>
          <div><span>Gas limit / used</span><strong>{BigInt(data.gas).toString()} / {BigInt(data.receipt.gasUsed).toString()}</strong></div>
          <div><span>Effective gas price</span><strong>{formatGwei(data.receipt.effectiveGasPrice)}</strong></div>
          <div><span>Max fee / priority fee</span><strong>{formatGwei(data.maxFeePerGas)} / {formatGwei(data.maxPriorityFeePerGas)}</strong></div>
          <div><span>Network fee estimate </span><strong>{formatAssetAmount((BigInt(data.receipt.gasUsed) * BigInt(data.receipt.effectiveGasPrice)).toString(), data.chain)}</strong></div>
          <div><span>Simulated execution result</span><strong>{data.receipt.status === "0x1" ? "Success" : "Failed"}</strong></div>
          {token && <div><span>Recorded transfer fee</span><strong>{formatAssetAmount(data.internalFeeBase, asset)}</strong></div>}
          <details className="explorer-signature">
            <summary>Show input data</summary>
            <code>{data.input}</code>
          </details>
          {simulatedHeight !== null && <div><span>Block height </span><strong>#{simulatedHeight}</strong></div>}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="explorer-detail-card">
      <CardHeader><CardTitle>Solana transaction details</CardTitle><CardDescription>Solana transaction · This transaction was broadcast to the public network</CardDescription></CardHeader>
      <CardContent className="explorer-detail-rows">
        <div><span>Signature</span><code>{data.signature}</code></div>
        <div><span>Slot </span><strong>{simulatedHeight ?? "Pending"}</strong></div>
        <div><span>Recent blockhash</span><code>{data.recentBlockhash}</code></div>
        <div><span>Transaction version</span><strong>{data.transactionVersion}</strong></div>
        <div><span>Fee payer</span><code>{data.feePayer}</code></div>
        <div><span>Network fee </span><strong>{formatAssetAmount(data.meta.fee, "SOL")}</strong></div>
        {data.accountKeys.map((key, index) => (
          <div key={`${key}:${index}`}><span>Account key {index}</span><code>{key}</code></div>
        ))}
        {data.instructions.map((instruction, index) => (
          <div key={`${instruction.programId}:${index}`}>
            <span>Instruction {index} · {instruction.program} transfer</span>
            <strong>{instruction.parsed.info.source} → {instruction.parsed.info.destination} · {formatAssetAmount(instruction.parsed.info.lamports, "SOL")}</strong>
          </div>
        ))}
        <div><span>Execution result </span><strong>{data.meta.err === null ? "Success" : "Failed"}</strong></div>
      </CardContent>
    </Card>
  );
}

function displayAddressFromTransfer(topic: string): string {
  return `0x${topic.slice(-40)}`;
}

function walletLiveLabel(networkName: string) {
  if(networkName === "Ethereum") return "Live Ethereum Mainnet data from PublicNode JSON-RPC.";
  if(networkName === "Solana") return "Live Solana Mainnet-beta data from Solana public RPC.";
  if(networkName === "Cronos") return "Live Cronos Mainnet data from PublicNode JSON-RPC.";
  if(networkName === "USDC") return "Live USD Coin data from PublicNode JSON-RPC.";
  if(networkName === "Bitcoin") return "Live Bitcoin Mainnet data from Blockchain Explorer.";
}

function formatGwei(wei: string): string {
  const value = BigInt(wei);
  const whole = value / 1_000_000_000n;
  const fraction = (value % 1_000_000_000n).toString().padStart(9, "0").replace(/0+$/, "");
  return `${whole}${fraction ? `.${fraction}` : ""} Gwei`;
}

function walletTransactionLabel(type: string, networkName: string) {
  if (type === "SWAP") 
    return `${networkName} Mainnet${networkName === 'Solana' ? '-Beta' : ''} · Public swap`;
  if (type === "EARN_DEPOSIT")
    return `${networkName} Mainnet${networkName === 'Solana' ?'-Beta' : ''} · Public deposit`;
  if (type === "EARN_WITHDRAW")
    return `${networkName} Mainnet${networkName === 'Solana' ? '-Beta' : ''} · Public withdrawal`;
  if (type === "EARN_REWARD")
    return `${networkName} Mainnet${networkName === 'Solana' ? '-Beta' : ''} · Public reward`;
  if (["ADMIN_SEND", "TRANSFER", "FAUCET", "RECEIVE"].includes(type)) 
    return `${networkName} Mainnet${networkName === 'Solana' ? '-Beta' : ''} · Public transaction`;
  
  return type.replaceAll("_", " ").toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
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
        <Card className="explorer-not-found"><CardHeader><CardTitle>Transaction not found</CardTitle><CardDescription>No transaction matches this identifier.</CardDescription></CardHeader></Card>
      </main>
    );
  }
  const signedPayload = JSON.parse(transaction.signedPayload) as Record<string, unknown>;
  const displayPayload = { ...signedPayload };
  delete displayPayload.network;
  const protocolData = parseProtocolTransactionData(transaction.protocolData);
  const invalidProtocolData = transaction.protocolData !== null && protocolData === null;
  const chain = getExplorerChainForAsset(transaction.asset);
  const assetMetadata = ASSET_METADATA[transaction.asset];
  const network = chain ? getExplorerNetwork(chain) : null;
  const transactionType = walletTransactionLabel(transaction.type, network?.name ?? transaction.asset);
  const statusLabel = transaction.status === "CONFIRMED"
    ? "Success"
    : transaction.status === "PENDING"
      ? "Pending"
      : "Failed";
  const heightLabel = `${network?.heightLabel ?? "Block height"} `;
  const block = !chain || transaction.blockHeight === null ? null : await prisma.simBlock.findUnique({
    where: { chain_height: { chain, height: transaction.blockHeight } },
  });

  return (
    <main className="wallet-main subpage-main explorer-page">
      <PageHeader title={network?.transactionIdLabel === "Signature" ? "Signature details" : "Transaction details"} onBack="/" />

      <section className="explorer-detail-intro">
        <AssetLogo symbol={getAssetSymbol(transaction.asset)} asset={transaction.asset} size="md" />
        <div className="explorer-detail-identity">
          <div>
            <span className="section-eyebrow"><FileCode2 size={16} /> {transactionType}</span>
            <h2 className="font-bold">{formatAssetAmount(transaction.amountBase, transaction.asset)}</h2>
          </div>
        </div>
        <Badge variant={transaction.status === "CONFIRMED" ? "success" : transaction.status === "FAILED" ? "danger" : "default"}>{statusLabel}</Badge>
      </section>

      <Card className="explorer-detail-card">
        <CardHeader><CardTitle>Transaction overview</CardTitle><CardDescription>{walletLiveLabel(network?.name ?? getAssetDisplaySymbol(transaction.asset))}</CardDescription></CardHeader>
        <CardContent className="explorer-detail-rows">
          <div><span>{network?.transactionIdLabel ?? "Transaction ID"} </span><code>{transaction.simHash}</code></div>
          <div><span>Network</span><strong>{network?.name ?? getAssetDisplaySymbol(transaction.asset)}</strong></div>
          {/* {network && <div><span>Address format</span><strong>{network.addressFormat}</strong></div>} */}
          <div><span>From</span><code>{labelAddress(transaction.from)}</code></div>
          <div><span>To</span><code>{labelAddress(transaction.to)}</code></div>
          <div><span>Asset</span><strong>{getAssetDisplaySymbol(transaction.asset)} · {assetMetadata.kind === "token" ? assetMetadata.standard : "Native asset"}</strong></div>
          <div><span>Amount</span><strong>{formatAssetAmount(transaction.amountBase, transaction.asset)}</strong></div>
          <div><span>Fee </span><strong>{formatAssetAmount(transaction.feeBase, transaction.asset)}</strong></div>
          {network?.supportsConfirmations && <div><span>Confirmations </span><strong>{transaction.confirmations}</strong></div>}
          {block && <div><span>{heightLabel}</span><strong>#{block.height}</strong></div>}
          {!block && transaction.status === "PENDING" && <div><span>{heightLabel}</span><strong>Pending</strong></div>}
          {block && <div><span>Block hash </span><code>{block.hash}</code></div>}
          <div><span>Timestamp</span><strong>{transaction.ts.toLocaleString()}</strong></div>
        </CardContent>
      </Card>

      {protocolData && <ProtocolDetails data={protocolData} simulatedHeight={transaction.blockHeight} asset={transaction.asset} />}
      {invalidProtocolData && (
        <Card className="explorer-detail-card">
          <CardHeader><CardTitle>Chain-specific details could not be validated</CardTitle><CardDescription>The saved chain-specific data could not be validated. The original transaction record remains available below.</CardDescription></CardHeader>
        </Card>
      )}

      <Card className="explorer-detail-card">
        <CardHeader>
          <CardTitle>Transaction payload</CardTitle>
          <CardDescription>
            {transaction.type === "SWAP"
              ? "Signed blockchain swap instruction, this transaction was broadcast to a public chain."
              : "Signed blockchain transaction payload, this transaction was broadcast to a public chain."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <pre className="explorer-payload">{JSON.stringify(displayPayload, null, 2)}</pre>
          <details className="explorer-signature">
            <summary>Show request signature</summary>
            <code>{transaction.signature}</code>
          </details>
        </CardContent>
      </Card>

      <Card className="explorer-detail-card">
        <CardHeader><CardTitle>Value flow</CardTitle><CardDescription>Amount and fee allocation for this transfer.</CardDescription></CardHeader>
        <CardContent className="explorer-detail-rows">
          {transaction.entries.map((entry) => (
            <div key={entry.id}>
              <span>{valueFlowLabel(entry.account.kind, entry.amountBase)} · {entry.asset}</span>
              <strong>{formatAssetAmount(entry.amountBase, entry.asset)}</strong>
            </div>
          ))}
        </CardContent>
      </Card>

      <Button asChild variant="secondary"><Link href="/terminal"><ArrowLeft size={16} />Return to explorer</Link></Button>
      <p className="explorer-disclaimer">&copy; 2026 Ult Wallet · All Rights Reserved.</p>
    </main>
  );
}
