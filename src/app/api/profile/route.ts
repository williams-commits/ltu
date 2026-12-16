import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  if (!walletId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = z.object({ handle: z.string().trim().min(3).max(24).regex(/^[a-zA-Z0-9_-]+$/) }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid handle" }, { status: 400 });
  try {
    await prisma.user.update({ where: { walletId }, data: { handle: body.data.handle } });
    return NextResponse.json({ handle: body.data.handle });
  } catch {
    return NextResponse.json({ error: "Handle already taken" }, { status: 409 });
  }
}
