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

  const [transactions, totalTransactions, statusGroups] = await Promise.all([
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
  ]);
  const statusCounts = Object.fromEntries(
    statusGroups.map((row) => [row.status, row._count._all]),
  );
  const matchingTransactions = await prisma.transaction.count({ where });

  return NextResponse.json({
    transactions,
    stats: {
      totalTransactions,
      matchingTransactions,
      pending: statusCounts.PENDING ?? 0,
      confirmed: statusCounts.CONFIRMED ?? 0,
      failed: statusCounts.FAILED ?? 0,
    },
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(matchingTransactions / pageSize)),
  });
}
