import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { newNonce } from "@/lib/session";
import { NETWORK } from "@/lib/constants";
import { isAddress } from "ethers";
import { consumeRateLimit } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  const body = z.object({ address: z.string().min(1) }).safeParse(await request.json());
  if (!body.success || !isAddress(body.data.address)) return NextResponse.json({ error: "Invalid ETH address" }, { status: 400 });
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!consumeRateLimit(`challenge:${forwarded}:${body.data.address.toLowerCase()}`, 10, 60_000)) {
    return NextResponse.json({ error: "Too many challenge requests" }, { status: 429 });
  }
  const nonce = newNonce();
  const issuedAt = new Date();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  const message = JSON.stringify({
    domain: "ult-wallet.local",
    network: NETWORK,
    address: body.data.address,
    nonce,
    issuedAt: issuedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  });
  await prisma.challenge.create({
    data: { nonce, address: body.data.address, message, expiresAt },
  });
  return NextResponse.json({ message, nonce, expiresAt: expiresAt.toISOString() });
}
