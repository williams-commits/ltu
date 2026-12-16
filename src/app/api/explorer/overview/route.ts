import { NextRequest, NextResponse } from "next/server";
import { Asset, Chain, Prisma, TransactionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const assetsByChain: Record<Chain, Asset[]> = {
  ETH: ["ETH", "USDC"],
  CRO: ["CRO"],
  BTC: ["BTC"],
  SOL: ["SOL"],
};
const supportedChains = Object.keys(assetsByChain) as Chain[];
const supportedAssets: Asset[] = ["ETH", "BTC", "SOL", "CRO", "USDC"];
const supportedStatuses: TransactionStatus[] = ["PENDING", "CONFIRMED", "FAILED"];
const chains: Chain[] = ["ETH", "CRO", "BTC", "SOL"];

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const rawPage = Number(params.get("page") ?? "1");
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const query = params.get("q")?.trim().slice(0, 120) ?? "";
  const requestedChain = params.get("chain");
  const requestedAsset = params.get("asset");
  const requestedStatus = params.get("status");
  const pageSize = 12;

  const where: Prisma.TransactionWhereInput = {};
  if (requestedChain && supportedChains.includes(requestedChain as Chain)) {
    where.asset = { in: assetsByChain[requestedChain as Chain] };
  }
  if (requestedAsset && supportedAssets.includes(requestedAsset as Asset)) {
    where.asset = requestedAsset as Asset;
  }
  if (requestedStatus && supportedStatuses.includes(requestedStatus as TransactionStatus)) {
    where.status = requestedStatus as TransactionStatus;
  }
  if (query) {
    where.OR = [
      { simHash: { contains: query, mode: "insensitive" } },
      { from: { contains: query, mode: "insensitive" } },
      { to: { contains: query, mode: "insensitive" } },
    ];
  }

  const [transactions, totalTransactions, statusGroups, totalBlocks, blocksByChain] = await Promise.all([
    prisma.transaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        simHash: true,
        type: true,
        from: true,
        to: true,
        asset: true,
        amountBase: true,
        feeBase: true,
        status: true,
        confirmations: true,
        blockHeight: true,
        createdAt: true,
      },
    }),
    prisma.transaction.count(),
    prisma.transaction.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.simBlock.count(),
    Promise.all(chains.map((chain) =>
      prisma.simBlock.findMany({ where: { chain }, orderBy: { height: "desc" }, take: 4 }),
    )),
  ]);
  const blocks = blocksByChain.flat().sort((a, b) => b.ts.getTime() - a.ts.getTime());
  const blockHeights = [...new Set(blocks.map((block) => block.height))];
  const blockTransactions = blockHeights.length
    ? await prisma.transaction.groupBy({
        by: ["blockHeight", "asset"],
        where: { blockHeight: { in: blockHeights } },
        _count: { _all: true },
      })
    : [];
  const blockCounts = new Map<string, number>();
  for (const row of blockTransactions) {
    const chain = row.asset === "USDC" ? "ETH" : row.asset;
    const key = `${chain}:${row.blockHeight}`;
    blockCounts.set(key, (blockCounts.get(key) ?? 0) + row._count._all);
  }
  const statusCounts = Object.fromEntries(
    statusGroups.map((row) => [row.status, row._count._all]),
  );
  const [matchingTransactions, chainHeights] = await Promise.all([
    prisma.transaction.count({ where }),
    Promise.all(chains.map(async (chain) => {
      const latest = await prisma.simBlock.findFirst({
        where: { chain },
        orderBy: { height: "desc" },
        select: { chain: true, height: true },
      });
      return { chain, height: latest?.height ?? 0 };
    })),
  ]);

  return NextResponse.json({
    transactions,
    blocks: blocks.slice(0, 16).map((block) => ({
      ...block,
      transactionCount: blockCounts.get(`${block.chain}:${block.height}`) ?? 0,
    })),
    stats: {
      totalTransactions,
      matchingTransactions,
      totalBlocks,
      pending: statusCounts.PENDING ?? 0,
      confirmed: statusCounts.CONFIRMED ?? 0,
      failed: statusCounts.FAILED ?? 0,
      chainHeights,
    },
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(matchingTransactions / pageSize)),
  });
}
