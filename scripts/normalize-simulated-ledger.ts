import "dotenv/config";
import { Prisma, PrismaClient, TransactionType } from "@prisma/client";
import bs58 from "bs58";
import { deriveWallet } from "../src/lib/crypto/derivation";
import { ASSET_DECIMALS, Asset } from "../src/lib/constants";
import { ASSET_METADATA } from "../src/lib/asset-metadata";
import { canonicalPayload, SignedPayload, simulatedBlockHash, simulatedTransactionHash } from "../src/lib/ledger";
import { getAdminMnemonic, getFaucetMnemonic } from "../src/lib/platform";
import { signTreasuryPayload, treasuryAddress } from "../src/lib/treasury";

const prisma = new PrismaClient();
const chainForAsset = (asset: Asset): SignedPayload["chain"] => ASSET_METADATA[asset].chain;

async function normalizeLegacyTreasuryTransactions(
  type: Extract<TransactionType, "ADMIN_SEND" | "FAUCET">,
  oldFrom: string,
  walletMnemonic: string,
) {
  const wallet = await deriveWallet(walletMnemonic);
  const hashes = new Map<string, string>();
  const rows = await prisma.transaction.findMany({
    where: { type, from: oldFrom },
    orderBy: [{ createdAt: "asc" }, { nonce: "asc" }],
  });
  for (const row of rows) {
    const chain = chainForAsset(row.asset);
    const from = treasuryAddress(wallet, chain);
    const previousPayload = JSON.parse(row.signedPayload) as Omit<SignedPayload, "from" | "nonce" | "chain">;
    const latest = await prisma.transaction.findFirst({
      where: { from, asset: row.asset, id: { not: row.id } },
      orderBy: { nonce: "desc" },
      select: { nonce: true },
    });
    const nonce = Math.max(row.nonce, (latest?.nonce ?? 0) + 1);
    const payload: SignedPayload = { ...previousPayload, chain, from, nonce } as SignedPayload;
    const signature = await signTreasuryPayload(wallet, payload);
    const signedPayload = canonicalPayload(payload);
    const simHash = simulatedTransactionHash(row.asset, signedPayload, signature);
    hashes.set(row.simHash, simHash);
    await prisma.transaction.update({
      where: { id: row.id },
      data: {
        from,
        nonce,
        signedPayload,
        signature,
        simHash,
      },
    });
  }
  return { count: rows.length, hashes };
}

function jsonObject(value: Prisma.JsonValue): Prisma.JsonObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Prisma.JsonObject
    : null;
}

async function normalizeAuditReferences(hashes: Map<string, string>) {
  const audits = await prisma.auditLog.findMany({
    where: { action: { in: ["ADMIN_SEND", "ADMIN_AIRDROP", "TRANSFER_SUBMIT", "FAUCET_CLAIM"] } },
    select: { id: true, action: true, actorWalletId: true, createdAt: true, meta: true },
  });
  let updated = 0;
  let unresolved = 0;
  for (const audit of audits) {
    const metadata = jsonObject(audit.meta);
    if (!metadata) continue;
    let changed = false;
    const resolve = async (oldHash: string, recipient?: string, asset?: string) => {
      const direct = hashes.get(oldHash);
      if (direct) return direct;
      if ((audit.action === "ADMIN_SEND" || audit.action === "FAUCET_CLAIM") && asset && asset in ASSET_DECIMALS) {
        const tolerance = 10_000;
        const addresses = recipient
          ? [recipient]
          : (await prisma.wallet.findMany({
              where: { walletId: audit.actorWalletId },
              select: { address: true },
            })).map((wallet) => wallet.address);
        if (addresses.length === 0) {
          unresolved += 1;
          return oldHash;
        }
        const candidates = await prisma.transaction.findMany({
          where: {
            type: audit.action === "ADMIN_SEND" ? "ADMIN_SEND" : "FAUCET",
            to: { in: addresses },
            asset: asset as Asset,
            createdAt: {
              gte: new Date(audit.createdAt.getTime() - tolerance),
              lte: new Date(audit.createdAt.getTime() + tolerance),
            },
          },
          select: { simHash: true },
        });
        if (candidates.length === 1) return candidates[0].simHash;
      }
      unresolved += 1;
      return oldHash;
    };

    if (audit.action === "ADMIN_SEND" || audit.action === "TRANSFER_SUBMIT" || audit.action === "FAUCET_CLAIM") {
      if (typeof metadata.simHash === "string" && metadata.simHash.startsWith("sim_")) {
        const replacement = await resolve(
          metadata.simHash,
          typeof metadata.to === "string" ? metadata.to : undefined,
          typeof metadata.asset === "string" ? metadata.asset : undefined,
        );
        if (replacement !== metadata.simHash) {
          metadata.simHash = replacement;
          changed = true;
        }
      }
    } else if (audit.action === "ADMIN_AIRDROP" && Array.isArray(metadata.report)) {
      const report = await Promise.all(metadata.report.map(async (value) => {
        const row = jsonObject(value);
        if (!row || typeof row.simHash !== "string" || !row.simHash.startsWith("sim_")) return value;
        const replacement = await resolve(
          row.simHash,
          typeof row.address === "string" ? row.address : undefined,
          typeof row.asset === "string" ? row.asset : undefined,
        );
        if (replacement === row.simHash) return value;
        changed = true;
        return { ...row, simHash: replacement };
      }));
      if (changed) metadata.report = report;
    }

    if (changed) {
      await prisma.auditLog.update({ where: { id: audit.id }, data: { meta: metadata } });
      updated += 1;
    }
  }
  if (unresolved > 0) throw new Error(`Could not resolve ${unresolved} legacy audit transaction hash reference(s).`);
  return updated;
}

async function main() {
  const admin = await normalizeLegacyTreasuryTransactions("ADMIN_SEND", "ADMIN_TREASURY", getAdminMnemonic());
  const faucet = await normalizeLegacyTreasuryTransactions("FAUCET", "FAUCET_TREASURY", getFaucetMnemonic());
  const hashes = new Map([...admin.hashes, ...faucet.hashes]);
  const legacyTransactions = await prisma.transaction.findMany({
    where: { simHash: { startsWith: "sim_" } },
    select: { id: true, asset: true, signedPayload: true, signature: true, simHash: true },
  });
  for (const row of legacyTransactions) {
    const simHash = simulatedTransactionHash(row.asset, row.signedPayload, row.signature);
    hashes.set(row.simHash, simHash);
    await prisma.transaction.update({
      where: { id: row.id },
      data: { simHash },
    });
  }
  const auditCount = await normalizeAuditReferences(hashes);
  const allBlocks = await prisma.simBlock.findMany({
    select: { id: true, chain: true, height: true, hash: true, ts: true },
  });
  const legacyBlocks = allBlocks.filter((block) => {
    if (block.chain === "ETH" || block.chain === "CRO") return !/^0x[0-9a-f]{64}$/.test(block.hash);
    if (block.chain === "BTC") return !/^[0-9a-f]{64}$/.test(block.hash);
    try {
      return bs58.decode(block.hash).length !== 32;
    } catch {
      return true;
    }
  });
  for (const block of legacyBlocks) {
    await prisma.simBlock.update({
      where: { id: block.id },
      data: { hash: simulatedBlockHash(block.chain, `${block.height}:${block.ts.toISOString()}`) },
    });
  }
  console.log(`Normalized ${admin.count} admin sends, ${faucet.count} faucet records, ${legacyTransactions.length} transaction IDs, ${auditCount} audit references, and ${legacyBlocks.length} block IDs.`);
}

main()
  .catch((error) => {
    console.error("[normalize-simulated-ledger] failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
