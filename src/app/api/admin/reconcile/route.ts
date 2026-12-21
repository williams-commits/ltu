import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { ASSET_DECIMALS } from "@/lib/constants";
import { SUPPORTED_ASSETS } from "@/lib/asset-metadata";

export async function GET() {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const assets = SUPPORTED_ASSETS;
  const results = [];
  let pass = true;
  for (const asset of assets) {
    const genesis = await prisma.transaction.findMany({
      where: { idempotencyKey: `genesis-${asset}` },
      include: { entries: true },
    });
    const minted = genesis.flatMap((tx) => tx.entries)
      .filter((entry) => entry.asset === asset)
      .reduce((sum, entry) => {
        const amount = BigInt(entry.amountBase);
        return amount > BigInt(0) ? sum + amount : sum;
      }, BigInt(0));
    const supply = BigInt("1000000") * BigInt(10) ** BigInt(ASSET_DECIMALS[asset]);
    const allEntries = await prisma.journalEntry.findMany({ where: { asset }, select: { amountBase: true } });
    const journalSum = allEntries.reduce((sum, entry) => sum + BigInt(entry.amountBase), BigInt(0));
    const ok = minted === supply && journalSum === BigInt(0);
    if (!ok) pass = false;
    results.push({ asset, minted: minted.toString(), supply: supply.toString(), ok });
  }
  await prisma.auditLog.create({
    data: { actorWalletId: walletId!, action: "ADMIN_RECONCILE", meta: { pass, results } },
  });
  return NextResponse.json({ pass, results });
}
