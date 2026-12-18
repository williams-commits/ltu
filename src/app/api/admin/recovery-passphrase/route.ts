import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import {
  createRecoveryPassphrase,
  hashRecoveryPassphrase,
  assertWalletRecoveryConfigured,
  verifyRecoveryPassphrase,
} from "@/lib/server/wallet-recovery";

const PASSPHRASE_HASH_SETTING = "admin_recovery_passphrase_hash";
const PENDING_PASSPHRASE_SETTING = "admin_recovery_passphrase_pending";
const noStore = { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" };

async function getAdminWalletId(): Promise<string | null> {
  const walletId = await getSessionWallet();
  if (!walletId) return null;
  const actor = await prisma.user.findUnique({ where: { walletId } });
  return actor?.role === "ADMIN" ? walletId : null;
}

export async function GET() {
  const walletId = await getAdminWalletId();
  if (!walletId) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: noStore });
  let encryptionKeyConfigured = true;
  try {
    assertWalletRecoveryConfigured();
  } catch {
    encryptionKeyConfigured = false;
  }
  const [configured, pending] = await Promise.all([
    prisma.platformSetting.findUnique({ where: { key: PASSPHRASE_HASH_SETTING }, select: { key: true } }),
    prisma.platformSetting.findUnique({ where: { key: PENDING_PASSPHRASE_SETTING }, select: { key: true } }),
  ]);
  return NextResponse.json(
    { configured: Boolean(configured), pending: Boolean(pending), encryptionKeyConfigured },
    { headers: noStore },
  );
}

export async function POST(request: NextRequest) {
  const walletId = await getAdminWalletId();
  if (!walletId) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: noStore });
  try {
    assertWalletRecoveryConfigured();
  } catch {
    return NextResponse.json(
      { error: "WALLET_BACKUP_ENCRYPTION_KEY is not configured on this server" },
      { status: 503, headers: noStore },
    );
  }
  const body = z.object({
    action: z.enum(["start", "confirm", "rotate"]),
    passphrase: z.string().min(32).max(128).optional(),
  }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400, headers: noStore });

  if (body.data.action === "rotate") {
    const passphrase = createRecoveryPassphrase();
    const value = hashRecoveryPassphrase(passphrase);
    const rotated = await prisma.$transaction(async (transaction) => {
      const configured = await transaction.platformSetting.findUnique({
        where: { key: PASSPHRASE_HASH_SETTING },
        select: { key: true },
      });
      if (!configured) return false;
      await transaction.platformSetting.update({
        where: { key: PASSPHRASE_HASH_SETTING },
        data: { value },
      });
      await transaction.platformSetting.deleteMany({ where: { key: PENDING_PASSPHRASE_SETTING } });
      await transaction.auditLog.create({
        data: { actorWalletId: walletId, action: "ADMIN_RECOVERY_PASSPHRASE_ROTATED", meta: {} },
      });
      return true;
    });
    if (!rotated) {
      return NextResponse.json(
        { error: "Admin recovery passphrase has not been configured" },
        { status: 409, headers: noStore },
      );
    }
    return NextResponse.json({ passphrase }, { headers: noStore });
  }

  if (body.data.action === "start") {
    const passphrase = createRecoveryPassphrase();
    const value = hashRecoveryPassphrase(passphrase);
    const started = await prisma.$transaction(async (transaction) => {
      const configured = await transaction.platformSetting.findUnique({
        where: { key: PASSPHRASE_HASH_SETTING },
        select: { key: true },
      });
      if (configured) return false;
      await transaction.platformSetting.upsert({
        where: { key: PENDING_PASSPHRASE_SETTING },
        create: { key: PENDING_PASSPHRASE_SETTING, value },
        update: { value },
      });
      await transaction.auditLog.create({
        data: { actorWalletId: walletId, action: "ADMIN_RECOVERY_PASSPHRASE_SETUP", meta: { stage: "generated" } },
      });
      return true;
    });
    if (!started) {
      return NextResponse.json(
        { error: "Admin recovery passphrase is already configured" },
        { status: 409, headers: noStore },
      );
    }
    return NextResponse.json({ passphrase }, { headers: noStore });
  }

  if (!body.data.passphrase) {
    return NextResponse.json({ error: "Passphrase is required" }, { status: 400, headers: noStore });
  }
  const confirmed = await prisma.$transaction(async (transaction) => {
    const configured = await transaction.platformSetting.findUnique({
      where: { key: PASSPHRASE_HASH_SETTING },
      select: { key: true },
    });
    if (configured) return "configured" as const;
    const pending = await transaction.platformSetting.findUnique({
      where: { key: PENDING_PASSPHRASE_SETTING },
    });
    if (!pending || !verifyRecoveryPassphrase(body.data.passphrase!, pending.value)) return "invalid" as const;
    await transaction.platformSetting.create({
      data: { key: PASSPHRASE_HASH_SETTING, value: pending.value },
    });
    await transaction.platformSetting.delete({ where: { key: PENDING_PASSPHRASE_SETTING } });
    await transaction.auditLog.create({
      data: { actorWalletId: walletId, action: "ADMIN_RECOVERY_PASSPHRASE_SETUP", meta: { stage: "confirmed" } },
    });
    return "confirmed" as const;
  });
  if (confirmed === "configured") {
    return NextResponse.json(
      { error: "Admin recovery passphrase is already configured" },
      { status: 409, headers: noStore },
    );
  }
  if (confirmed === "invalid") {
    return NextResponse.json({ error: "Passphrase does not match the generated value" }, { status: 403, headers: noStore });
  }
  return NextResponse.json({ configured: true }, { headers: noStore });
}
