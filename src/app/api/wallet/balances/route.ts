import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { ASSET_DECIMALS, type Asset } from "@/lib/constants";

export async function GET() {
  const walletId = await getSessionWallet();
  if (!walletId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const accounts = await prisma.account.findMany({
    where: { walletId, kind: "USER" },
    include: { entries: true },
  });
  const balances = Object.fromEntries(
    Object.keys(ASSET_DECIMALS).map((asset) => [asset, "0"]),
  ) as Record<Asset, string>;
  for (const account of accounts) {
    balances[account.asset] = account.entries
      .reduce((sum, entry) => sum + BigInt(entry.amountBase), BigInt(0))
      .toString();
  }
  const wallets = await prisma.wallet.findMany({ where: { walletId } });
  const transactions = await prisma.transaction.findMany({
    where: { OR: [{ from: { in: wallets.map((wallet) => wallet.address) } }, { to: { in: wallets.map((wallet) => wallet.address) } }] },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return NextResponse.json({ balances, wallets, transactions });
}
