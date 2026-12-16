import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(_request: NextRequest, context: { params: Promise<{ hash: string }> }) {
  const { hash } = await context.params;
  const transaction = await prisma.transaction.findUnique({
    where: { simHash: hash },
    include: { entries: true },
  });
  if (!transaction) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ transaction });
}
