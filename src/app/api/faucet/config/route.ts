import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { SUPPORTED_ASSETS } from "@/lib/asset-metadata";

export async function GET() {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const [saved, accounts] = await Promise.all([
    prisma.faucetConfig.findMany({ orderBy: { asset: "asc" } }),
    prisma.account.findMany({
      where: { kind: "FAUCET_TREASURY" },
      include: { entries: true },
    }),
  ]);
  const configs = new Map(saved.map((config) => [config.asset, config]));
  const reserves = new Map<string, bigint>();
  for (const account of accounts) {
    const accountBalance = account.entries.reduce(
      (balance, entry) => balance + BigInt(entry.amountBase),
      0n,
    );
    reserves.set(account.asset, (reserves.get(account.asset) ?? 0n) + accountBalance);
  }
  return NextResponse.json({
    config: SUPPORTED_ASSETS.map((asset) => ({
      ...(configs.get(asset) ?? { asset, dripBase: "0", cooldownSec: 86400 }),
      reserveBase: (reserves.get(asset) ?? 0n).toString(),
    })),
  });
}

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = z.object({
    asset: z.enum(SUPPORTED_ASSETS),
    dripBase: z.string().regex(/^(0|[1-9]\d{0,77})$/),
    cooldownSec: z.number().int().min(1).max(31_536_000),
  }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid config" }, { status: 400 });
  if (BigInt(body.data.dripBase) > 0n) {
    const reserves = await prisma.account.findMany({
      where: { kind: "FAUCET_TREASURY", asset: body.data.asset },
      include: { entries: true },
    });
    const reserveBase = reserves.reduce(
      (balance, account) => balance + account.entries.reduce(
        (accountBalance, entry) => accountBalance + BigInt(entry.amountBase),
        0n,
      ),
      0n,
    );
    if (BigInt(body.data.dripBase) > reserveBase) {
      return NextResponse.json(
        { error: "Drip amount exceeds the available faucet reserve" },
        { status: 409 },
      );
    }
  }
  const config = await prisma.faucetConfig.upsert({
    where: { asset: body.data.asset },
    update: { dripBase: body.data.dripBase, cooldownSec: body.data.cooldownSec },
    create: body.data,
  });
  await prisma.auditLog.create({
    data: { actorWalletId: walletId!, action: "FAUCET_CONFIG", meta: body.data },
  });
  return NextResponse.json({ config });
}
