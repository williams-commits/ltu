import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";

export async function GET() {
  const walletId = await getSessionWallet();
  if (!walletId) {
    return NextResponse.json(
      { authenticated: false },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  const user = await prisma.user.findUnique({
    where: { walletId },
    include: { wallets: true },
  });
  if (!user) {
    return NextResponse.json(
      { authenticated: false },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(
    { authenticated: true, user },
    { headers: { "Cache-Control": "no-store" } },
  );
}
