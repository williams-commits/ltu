import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = z.object({ address: z.string(), frozen: z.boolean() }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const wallet = await prisma.wallet.update({ where: { address: body.data.address }, data: { frozen: body.data.frozen } });
  await prisma.auditLog.create({
    data: { actorWalletId: walletId!, action: "ADMIN_FREEZE", meta: { address: wallet.address, frozen: wallet.frozen } },
  });
  return NextResponse.json({ wallet });
}
