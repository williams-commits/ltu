import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { FEES, NETWORK } from "@/lib/constants";
import { getNextNonce } from "@/lib/ledger-engine";
import { compatibleWalletChains } from "@/lib/address";
import { ASSET_METADATA, SUPPORTED_ASSETS } from "@/lib/asset-metadata";

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = z.object({
    targetWalletId: z.string(),
    asset: z.enum(SUPPORTED_ASSETS),
  }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid reset request" }, { status: 400 });

  const account = await prisma.account.findFirst({
    where: { walletId: body.data.targetWalletId, kind: "USER", asset: body.data.asset },
    include: { entries: true },
  });
  if (!account) return NextResponse.json({ ok: true, reset: "0" });
  const balance = account.entries.reduce((sum, entry) => sum + BigInt(entry.amountBase), BigInt(0));
  if (balance <= 0n) return NextResponse.json({ ok: true, reset: balance.toString() });

  await prisma.$transaction(async (tx) => {
    const chain = ASSET_METADATA[body.data.asset].chain;
    const target = await tx.wallet.findFirst({
      where: { walletId: body.data.targetWalletId, chain: { in: compatibleWalletChains(chain) } },
    });
    if (!target) throw new Error("Target wallet address is unavailable");
    const nonce = await getNextNonce(prisma, target.address, body.data.asset);
    let adminTreasury = await tx.account.findFirst({ where: { walletId: null, kind: "ADMIN_TREASURY", asset: body.data.asset } });
    if (!adminTreasury) adminTreasury = await tx.account.create({ data: { kind: "ADMIN_TREASURY", asset: body.data.asset } });

    const transaction = await tx.transaction.create({
      data: {
        simHash: `reset-${Date.now()}-${body.data.targetWalletId}-${body.data.asset}`,
        type: "ADMIN_SEND",
        from: target.address,
        to: "ADMIN_TREASURY",
        asset: body.data.asset,
        amountBase: balance.toString(),
        feeBase: FEES[body.data.asset],
        nonce,
        signedPayload: JSON.stringify({ network: NETWORK, reset: true }),
        signature: "ADMIN_RESET",
        idempotencyKey: `reset:${body.data.targetWalletId}:${body.data.asset}:${Date.now()}`,
        status: "CONFIRMED",
        confirmations: 1,
        ts: new Date(),
      },
    });
    await tx.journalEntry.createMany({
      data: [
        { txId: transaction.id, accountId: account.id, amountBase: `-${balance}`, asset: body.data.asset },
        { txId: transaction.id, accountId: adminTreasury.id, amountBase: balance.toString(), asset: body.data.asset },
      ],
    });
  });
  await prisma.auditLog.create({
    data: { actorWalletId: walletId!, action: "WALLET_BALANCE_RESET", meta: { targetWalletId: body.data.targetWalletId, asset: body.data.asset, balance: balance.toString() } },
  });
  return NextResponse.json({ ok: true, reset: balance.toString() });
}
