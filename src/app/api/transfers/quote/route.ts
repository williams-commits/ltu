import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { getNextNonce } from "@/lib/ledger-engine";
import { FEES } from "@/lib/constants";

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  if (!walletId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = z.object({
    from: z.string(),
    to: z.string(),
    asset: z.enum(["ETH", "BTC", "SOL", "CRO", "USDC"]),
  }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid quote" }, { status: 400 });
  const nonce = await getNextNonce(prisma, body.data.from, body.data.asset);
  return NextResponse.json({ feeBase: FEES[body.data.asset], nonce, network: "ult-demo-1" });
}
