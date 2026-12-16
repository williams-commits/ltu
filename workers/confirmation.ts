import "dotenv/config";
import { createHash } from "node:crypto";
import { PrismaClient, Chain } from "@prisma/client";
import { BLOCK_SECONDS, CONFIRMATIONS } from "../src/lib/constants";
import { advanceConfirmation } from "../src/lib/confirmation";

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
  const hash = `sim_${createHash("sha256").update(`${chain}:${height}:${Date.now()}`).digest("hex")}`;
  await prisma.simBlock.create({ data: { chain, height, hash } });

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

for (const chain of ["ETH", "CRO", "BTC", "SOL"] as Chain[]) {
  setInterval(() => void tick(chain).catch(console.error), BLOCK_SECONDS[chain] * 1000);
  void tick(chain).catch(console.error);
}

process.on("SIGINT", async () => {
  await prisma.$disconnect();
  process.exit(0);
});
