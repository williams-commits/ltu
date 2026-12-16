import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";

export async function GET() {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const [walletCount, wallets, transactions] = await Promise.all([
    prisma.user.count(),
    prisma.wallet.count(),
    prisma.transaction.count(),
  ]);
  const treasury = await prisma.account.findMany({
    where: { kind: { in: ["FAUCET_TREASURY", "ADMIN_TREASURY", "FEE_COLLECTOR"] } },
    include: { entries: true },
  });
  const supply = Object.fromEntries(["ETH", "BTC", "SOL", "CRO", "USDC"].map((asset) => [asset, "0"]));
  for (const account of treasury) {
    supply[account.asset] = (
      BigInt(supply[account.asset]) +
      account.entries.reduce((sum, entry) => sum + BigInt(entry.amountBase), BigInt(0))
    ).toString();
  }
  return NextResponse.json({ users: walletCount, wallets, transactions, treasury: supply });
}
