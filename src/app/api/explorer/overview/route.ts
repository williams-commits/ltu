import { NextRequest, NextResponse } from "next/server";
import { Asset, Chain, Prisma, TransactionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SUPPORTED_ASSETS, getAssetsForChain } from "@/lib/asset-metadata";
import { SUPPORTED_CHAINS } from "@/lib/constants";

const supportedChains: readonly Chain[] = SUPPORTED_CHAINS;
const supportedAssets: readonly Asset[] = SUPPORTED_ASSETS;
const supportedStatuses: TransactionStatus[] = ["PENDING", "CONFIRMED", "FAILED"];

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const rawPage = Number(params.get("page") ?? "1");
  const requestedPage = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const query = params.get("q")?.trim().slice(0, 120) ?? "";
  const requestedChain = params.get("chain");
  const requestedAsset = params.get("asset");
  const requestedStatus = params.get("status");
  const pageSize = 10;

  const where: Prisma.TransactionWhereInput = {};
  if (requestedChain && supportedChains.includes(requestedChain as Chain)) {
    where.asset = { in: getAssetsForChain(requestedChain as Chain) };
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

  const [totalTransactions, statusGroups, matchingTransactions] = await Promise.all([
    prisma.transaction.count(),
    prisma.transaction.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.transaction.count({ where }),
  ]);
  const page = requestedPage;
  const transactions = await prisma.transaction.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: 0,
    take: Math.min(page * pageSize, matchingTransactions),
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
  });
  const statusCounts = Object.fromEntries(
    statusGroups.map((row) => [row.status, row._count._all]),
  );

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
  });
}
