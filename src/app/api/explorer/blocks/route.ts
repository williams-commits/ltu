import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const blocks = await prisma.simBlock.findMany({ orderBy: { ts: "desc" }, take: 30 });
  return NextResponse.json({ blocks });
}
