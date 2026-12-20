import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { SUPPORTED_ASSETS } from "@/lib/asset-metadata";

export async function GET() {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json({ config: await prisma.faucetConfig.findMany({ orderBy: { asset: "asc" } }) });
}

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = z.object({
    asset: z.enum(SUPPORTED_ASSETS),
    dripBase: z.string(),
    cooldownSec: z.number().int().positive(),
  }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid config" }, { status: 400 });
  const config = await prisma.faucetConfig.update({
    where: { asset: body.data.asset },
    data: { dripBase: body.data.dripBase, cooldownSec: body.data.cooldownSec },
  });
  await prisma.auditLog.create({
    data: { actorWalletId: walletId!, action: "FAUCET_CONFIG", meta: body.data },
  });
  return NextResponse.json({ config });
}
