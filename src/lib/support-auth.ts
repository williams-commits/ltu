import { Role } from "@prisma/client";
import { getSessionWallet } from "@/lib/session";
import { prisma } from "@/lib/prisma";

export type SupportActor = { walletId: string; role: Role };

export async function getSupportActor(): Promise<SupportActor | null> {
  const walletId = await getSessionWallet();
  if (!walletId) return null;
  const user = await prisma.user.findUnique({
    where: { walletId },
    select: { role: true },
  });
  return user ? { walletId, role: user.role } : null;
}

export function canReadSupportConversation(
  actor: SupportActor,
  userWalletId: string,
): boolean {
  return actor.role === "ADMIN" || actor.role === "SUPPORT" || actor.walletId === userWalletId;
}
