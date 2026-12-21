import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { SUPPORTED_ASSETS } from "@/lib/asset-metadata";

export async function GET() {
  const walletId = await getSessionWallet();
  if (!walletId) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const user = await prisma.user.findUnique({
    where: { walletId },
    select: { visibleAssets: true },
  });
  if (!user) {
    return NextResponse.json(
      { error: "Wallet session not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { visibleAssets: user.visibleAssets },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PUT(request: NextRequest) {
  const walletId = await getSessionWallet();
  if (!walletId) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const body = z.object({
    visibleAssets: z.array(z.enum(SUPPORTED_ASSETS)).max(SUPPORTED_ASSETS.length),
  }).safeParse(await request.json());
  if (!body.success) {
    return NextResponse.json(
      { error: "Invalid wallet preferences" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const user = await prisma.user.update({
    where: { walletId },
    data: { visibleAssets: [...new Set(body.data.visibleAssets)] },
    select: { visibleAssets: true },
  });
  return NextResponse.json(
    { visibleAssets: user.visibleAssets },
    { headers: { "Cache-Control": "no-store" } },
  );
}
