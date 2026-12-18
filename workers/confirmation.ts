import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaClient, Chain } from "@prisma/client";
import { BLOCK_SECONDS, CONFIRMATIONS } from "../src/lib/constants";
import { advanceConfirmation } from "../src/lib/confirmation";
import { simulatedBlockHash } from "../src/lib/ledger";

const prisma = new PrismaClient();

const chainRequired: Record<Chain, number> = {
  ETH: CONFIRMATIONS.ETH,
  CRO: CONFIRMATIONS.CRO,
  BTC: CONFIRMATIONS.BTC,
  SOL: CONFIRMATIONS.SOL,
};

async function tick(chain: Chain) {
  const latest = await prisma.simBlock.findFirst({
    where: { chain },
    orderBy: { height: "desc" },
  });
  const height = (latest?.height ?? 0) + 1;
  const ts = new Date();
  const hash = simulatedBlockHash(chain, `${height}:${ts.toISOString()}:${randomUUID()}`);
  await prisma.simBlock.create({ data: { chain, height, hash, ts } });

  const assetMap: Record<Chain, string[]> = {
    ETH: ["ETH", "USDC"],
    CRO: ["CRO"],
    BTC: ["BTC"],
    SOL: ["SOL"],
  };
  const transactions = await prisma.transaction.findMany({
    where: { status: "PENDING", asset: { in: assetMap[chain] as never } },
  });
  let advanced = 0;
  for (const transaction of transactions) {
    if (await advanceConfirmation(
      (update) => prisma.transaction.updateMany(update),
      transaction,
      height,
      chainRequired[chain],
    )) advanced += 1;
  }
  console.log(`[worker] ${chain} block ${height}, advanced ${advanced}/${transactions.length} pending tx`);
}

const timers = (["ETH", "CRO", "BTC", "SOL"] as Chain[]).map((chain) =>
  setInterval(() => void tick(chain).catch(console.error), BLOCK_SECONDS[chain] * 1000),
);

for (const chain of ["ETH", "CRO", "BTC", "SOL"] as Chain[]) {
  void tick(chain).catch(console.error);
}

async function shutdown() {
  for (const timer of timers) clearInterval(timer);
  await prisma.$disconnect();
  process.exit(0);
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
