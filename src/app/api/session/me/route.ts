import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";

export async function GET() {
  const walletId = await getSessionWallet();
  if (!walletId) return NextResponse.json({ authenticated: false }, { status: 401 });
  const user = await prisma.user.findUnique({
    where: { walletId },
    include: { wallets: true },
  });
  return NextResponse.json({ authenticated: true, user });
}
