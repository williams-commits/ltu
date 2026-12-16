import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const transactions = await prisma.transaction.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const handleRows = await prisma.wallet.findMany({
    where: { address: { in: [...new Set(transactions.flatMap((tx) => [tx.from, tx.to]))] } },
    include: { user: { select: { handle: true } } },
  });
  const handles = Object.fromEntries(handleRows.map((wallet) => [wallet.address, wallet.user.handle]));
  return NextResponse.json({
    feed: transactions.map((tx) => ({ ...tx, fromHandle: handles[tx.from] ?? null, toHandle: handles[tx.to] ?? null })),
  });
}
