import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { balanceFromEntries } from "@/lib/swap-engine";
import { SUPPORTED_ASSETS } from "@/lib/asset-metadata";

export async function GET() {
  const walletId = await getSessionWallet();
  if (!walletId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const accounts = await prisma.account.findMany({
    where: { walletId: null, kind: "ADMIN_TREASURY" },
    select: { asset: true, entries: { select: { amountBase: true } } },
  });
  const availableAssets = accounts
    .filter((account) => SUPPORTED_ASSETS.includes(account.asset) && balanceFromEntries(account.entries) > 0n)
    .map((account) => account.asset);

  return NextResponse.json({ availableAssets });
}
