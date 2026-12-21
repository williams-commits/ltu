import "dotenv/config";
import { PrismaClient, type Transaction } from "@prisma/client";
import { z } from "zod";
import { ASSET_METADATA, SUPPORTED_ASSETS } from "../src/lib/asset-metadata";
import { SUPPORTED_CHAINS, type Asset } from "../src/lib/constants";
import { validateAddress } from "../src/lib/address";
import {
  createProtocolTransactionData,
  parseProtocolTransactionData,
} from "../src/lib/protocol-transactions";
import { type SignedPayload } from "../src/lib/ledger";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");
const help = process.argv.includes("--help") || process.argv.includes("-h");

const PayloadSchema = z.object({
  network: z.literal("ult-demo-1"),
  chain: z.enum(SUPPORTED_CHAINS),
  from: z.string().min(1),
  to: z.string().min(1),
  asset: z.enum(SUPPORTED_ASSETS),
  amountBase: z.string().regex(/^\d+$/),
  feeBase: z.string().regex(/^\d+$/),
  nonce: z.number().int().positive(),
  ts: z.string().datetime(),
});

function getPayload(transaction: Transaction): { payload: SignedPayload } | { reason: string } {
  if (!["TRANSFER", "ADMIN_SEND", "FAUCET"].includes(transaction.type)) {
    return { reason: "internal-accounting-record" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(transaction.signedPayload);
  } catch {
    return { reason: "invalid-signed-payload-json" };
  }
  const result = PayloadSchema.safeParse(parsed);
  if (!result.success) return { reason: "not-a-transfer-payload" };

  const payload = result.data;
  const metadata = ASSET_METADATA[payload.asset as Asset];
  if (
    metadata.chain !== payload.chain ||
    payload.asset !== transaction.asset ||
    payload.from !== transaction.from ||
    payload.to !== transaction.to ||
    payload.amountBase !== transaction.amountBase ||
    payload.feeBase !== transaction.feeBase ||
    payload.nonce !== transaction.nonce
  ) {
    return { reason: "payload-does-not-match-ledger-row" };
  }
  if (
    BigInt(payload.amountBase) <= 0n ||
    !validateAddress(payload.chain, payload.from) ||
    !validateAddress(payload.chain, payload.to)
  ) {
    return { reason: "invalid-chain-address-or-amount" };
  }

  return { payload: payload as SignedPayload };
}

function usage() {
  console.log([
    "Backfill missing protocol-shaped metadata for eligible historical transfers.",
    "",
    "Usage:",
    "  npm run backfill:protocol-data          # dry run",
    "  npm run backfill:protocol-data -- --apply",
    "",
    "Only protocolData is written. Signed payloads, transaction IDs, ledger entries,",
    "balances, nonces, statuses, and timestamps are never modified.",
    "The generated protocol fields are illustrative Ult templates, not real chain records.",
  ].join("\n"));
}

async function main() {
  if (help) {
    usage();
    return;
  }

  const transactions = await prisma.transaction.findMany({
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const evmCounts = new Map<string, number>();
  const skipReasons = new Map<string, number>();
  let eligible = 0;
  let updated = 0;

  for (const transaction of transactions) {
    const assetMetadata = ASSET_METADATA[transaction.asset as Asset];
    let evmNonce = 0;
    if (assetMetadata.chain === "ETH" || assetMetadata.chain === "CRO") {
      const key = `${assetMetadata.chain}:${transaction.from.toLowerCase()}`;
      evmNonce = evmCounts.get(key) ?? 0;
      evmCounts.set(key, evmNonce + 1);
    }

    if (parseProtocolTransactionData(transaction.protocolData)) continue;
    const parsed = getPayload(transaction);
    if ("reason" in parsed) {
      skipReasons.set(parsed.reason, (skipReasons.get(parsed.reason) ?? 0) + 1);
      continue;
    }

    let protocolData;
    try {
      protocolData = createProtocolTransactionData(parsed.payload, transaction.simHash, evmNonce);
    } catch (error) {
      const reason = error instanceof Error ? `template-generation-failed: ${error.message}` : "template-generation-failed";
      skipReasons.set(reason, (skipReasons.get(reason) ?? 0) + 1);
      continue;
    }

    eligible += 1;
    if (!apply) continue;

    await prisma.transaction.update({
      where: { id: transaction.id },
      data: { protocolData },
    });
    updated += 1;
  }

  console.log(`${apply ? "Applied" : "Dry run"}: ${eligible} transaction(s) eligible, ${updated} updated, ${skipReasons.values().reduce((sum, count) => sum + count, 0)} skipped.`);
  for (const [reason, count] of skipReasons) console.log(`  ${reason}: ${count}`);
  if (!apply && eligible > 0) console.log("Review the skipped rows, then rerun with --apply to write protocolData.");
}

main()
  .catch((error) => {
    console.error("[backfill-protocol-transaction-data] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
