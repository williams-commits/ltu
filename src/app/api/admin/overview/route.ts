import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { deriveWallet } from "@/lib/crypto/derivation";
import { getAdminMnemonic } from "@/lib/platform";
import { Asset } from "@/lib/constants";
import { treasuryAddress } from "@/lib/treasury";

export async function GET() {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const [walletCount, wallets, transactions] = await Promise.all([
    prisma.user.count(),
    prisma.wallet.count(),
    prisma.transaction.count(),
  ]);
  const accounts = await prisma.account.findMany({
    where: { kind: { in: ["FAUCET_TREASURY", "ADMIN_TREASURY", "FEE_COLLECTOR"] } },
    include: { entries: true },
  });
  const assets: Asset[] = ["ETH", "BTC", "SOL", "CRO", "USDC"];
  const kinds = ["ADMIN_TREASURY", "FAUCET_TREASURY", "FEE_COLLECTOR"] as const;
  const treasury = Object.fromEntries(
    kinds.map((kind) => [kind, Object.fromEntries(assets.map((asset) => [asset, "0"]))]),
  ) as Record<(typeof kinds)[number], Record<Asset, string>>;
  for (const account of accounts) {
    treasury[account.kind as (typeof kinds)[number]][account.asset] = account.entries
      .reduce((sum, entry) => sum + BigInt(entry.amountBase), BigInt(0))
      .toString();
  }
  const adminWallet = await deriveWallet(getAdminMnemonic());
  const treasuryAddresses = {
    ETH: treasuryAddress(adminWallet, "ETH"),
    CRO: treasuryAddress(adminWallet, "CRO"),
    BTC: treasuryAddress(adminWallet, "BTC"),
    SOL: treasuryAddress(adminWallet, "SOL"),
  };
  return NextResponse.json({ users: walletCount, wallets, transactions, treasury, treasuryAddresses });
}
