import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(_request: NextRequest, context: { params: Promise<{ hash: string }> }) {
  const { hash } = await context.params;
  const transaction = await prisma.transaction.findUnique({
    where: { simHash: hash },
    include: { entries: { include: { account: { select: { kind: true } } } } },
  });
  if (!transaction) return NextResponse.json({ error: "Not found" }, { status: 404 });
  let payload: unknown;
  try {
    payload = JSON.parse(transaction.signedPayload);
  } catch {
    return NextResponse.json({ error: "Stored transaction payload is invalid" }, { status: 500 });
  }
  return NextResponse.json({ transaction, payload });
}
