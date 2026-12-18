import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { decryptWalletRecovery, verifyRecoveryPassphrase } from "@/lib/server/wallet-recovery";

const PASSPHRASE_HASH_SETTING = "admin_recovery_passphrase_hash";
const noStore = { "Cache-Control": "no-store, max-age=0", Pragma: "no-cache" };

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ walletId: string }> },
) {
  const actorWalletId = await getSessionWallet();
  const actor = actorWalletId
    ? await prisma.user.findUnique({ where: { walletId: actorWalletId } })
    : null;
  if (actor?.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403, headers: noStore });
  }
  const adminWalletId = actor.walletId;

  const { walletId } = await context.params;
  if (!/^[\da-f]{64}$/i.test(walletId)) {
    return NextResponse.json({ error: "Wallet not found" }, { status: 404, headers: noStore });
  }
  const body = z.object({ passphrase: z.string().min(32).max(128) }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Passphrase is required" }, { status: 400, headers: noStore });

  const setting = await prisma.platformSetting.findUnique({ where: { key: PASSPHRASE_HASH_SETTING } });
  if (!setting) {
    return NextResponse.json({ error: "Admin recovery passphrase has not been configured" }, { status: 409, headers: noStore });
  }
  if (!verifyRecoveryPassphrase(body.data.passphrase, setting.value)) {
    return NextResponse.json({ error: "Invalid admin recovery passphrase" }, { status: 403, headers: noStore });
  }
  const [target, backup] = await Promise.all([
    prisma.user.findUnique({ where: { walletId }, select: { role: true } }),
    prisma.walletRecoveryBackup.findUnique({ where: { walletId } }),
  ]);
  if (target?.role !== "USER") {
    return NextResponse.json({ error: "Wallet not found" }, { status: 404, headers: noStore });
  }
  if (!backup) {
    return NextResponse.json(
      { error: "No server recovery backup exists. The wallet owner must sign in again to create one." },
      { status: 404, headers: noStore },
    );
  }

  let mnemonic: string;
  try {
    mnemonic = decryptWalletRecovery(walletId, backup);
  } catch {
    return NextResponse.json({ error: "Could not decrypt this wallet recovery backup" }, { status: 500, headers: noStore });
  }
  await prisma.auditLog.create({
    data: {
      actorWalletId: adminWalletId,
      action: "ADMIN_WALLET_RECOVERY_PHRASE_VIEWED",
      meta: { targetWalletId: walletId },
    },
  });
  return NextResponse.json({ mnemonic }, { headers: noStore });
}
