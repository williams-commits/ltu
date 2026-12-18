import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";

async function isAdmin(): Promise<boolean> {
  const walletId = await getSessionWallet();
  if (!walletId) return false;
  const actor = await prisma.user.findUnique({ where: { walletId } });
  return actor?.role === "ADMIN";
}

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const settings = await prisma.platformSetting.findMany({
    where: { key: { in: ["transfer_locked", "wallet_creation_method"] } },
  });
  return NextResponse.json({
    transferLocked: settings.find((item) => item.key === "transfer_locked")?.value === "true",
    walletCreationMethod: settings.find((item) => item.key === "wallet_creation_method")?.value === "passcode" ? "passcode" : "mnemonic",
  });
}

export async function PATCH(request: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = z.object({
    transferLocked: z.boolean().optional(),
    walletCreationMethod: z.enum(["mnemonic", "passcode"]).optional(),
  }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid settings" }, { status: 400 });
  if (body.data.transferLocked !== undefined) {
    await prisma.platformSetting.upsert({
      where: { key: "transfer_locked" },
      create: { key: "transfer_locked", value: String(body.data.transferLocked) },
      update: { value: String(body.data.transferLocked) },
    });
  }
  if (body.data.walletCreationMethod !== undefined) {
    await prisma.platformSetting.upsert({
      where: { key: "wallet_creation_method" },
      create: { key: "wallet_creation_method", value: body.data.walletCreationMethod },
      update: { value: body.data.walletCreationMethod },
    });
  }
  await prisma.auditLog.create({
    data: {
      actorWalletId: (await getSessionWallet())!,
      action: "PLATFORM_SETTINGS_UPDATE",
      meta: body.data,
    },
  });
  return NextResponse.json({ ok: true });
}
