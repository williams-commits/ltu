import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { verifyMessage } from "ethers";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSession, tokenHash } from "@/lib/session";

const walletSchema = z.object({
  ETH: z.string(),
  CRO: z.string(),
  BTC: z.string(),
  SOL: z.string(),
  publicKeys: z.object({
    ETH: z.string(),
    CRO: z.string(),
    BTC: z.string(),
    SOL: z.string(),
  }),
});

export async function POST(request: NextRequest) {
  const body = z.object({ message: z.string(), signature: z.string(), wallets: walletSchema.optional() }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  let parsed: { address: string; nonce: string; expiresAt: string };
  try {
    parsed = JSON.parse(body.data.message);
  } catch {
    return NextResponse.json({ error: "Invalid challenge" }, { status: 400 });
  }

  const challenge = await prisma.challenge.findUnique({ where: { nonce: parsed.nonce } });
  if (!challenge || challenge.used || challenge.expiresAt < new Date() || challenge.address !== parsed.address) {
    return NextResponse.json({ error: "Challenge expired or replayed" }, { status: 401 });
  }

  let recovered: string;
  try {
    recovered = verifyMessage(body.data.message, body.data.signature);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  if (recovered.toLowerCase() !== challenge.address.toLowerCase()) {
    return NextResponse.json({ error: "Signer mismatch" }, { status: 401 });
  }
  const consumed = await prisma.challenge.updateMany({
    where: { nonce: challenge.nonce, used: false, expiresAt: { gt: new Date() } },
    data: { used: true },
  });
  if (consumed.count !== 1) {
    return NextResponse.json({ error: "Challenge expired or replayed" }, { status: 401 });
  }
  const ethAddress = body.data.wallets?.ETH ?? challenge.address;
  const walletId = createHash("sha256").update(`ult-demo-1:${ethAddress.toLowerCase()}`).digest("hex");

  await prisma.user.upsert({
    where: { walletId },
    update: {},
    create: { walletId },
  });
  if (body.data.wallets) {
    const wallets = body.data.wallets;
    await prisma.wallet.upsert({
      where: { address: wallets.ETH },
      update: { walletId },
      create: { walletId, chain: "ETH", address: wallets.ETH, derivationPath: "m/44'/60'/0'/0/0", publicKey: wallets.publicKeys.ETH },
    });
    await prisma.wallet.upsert({
      where: { address: wallets.CRO },
      update: { walletId },
      create: { walletId, chain: "CRO", address: wallets.CRO, derivationPath: "m/44'/60'/0'/0/0", publicKey: wallets.publicKeys.CRO },
    });
    await prisma.wallet.upsert({
      where: { address: wallets.BTC },
      update: { walletId },
      create: { walletId, chain: "BTC", address: wallets.BTC, derivationPath: "m/84'/0'/0'/0/0", publicKey: wallets.publicKeys.BTC },
    });
    await prisma.wallet.upsert({
      where: { address: wallets.SOL },
      update: { walletId },
      create: { walletId, chain: "SOL", address: wallets.SOL, derivationPath: "m/44'/501'/0'/0'", publicKey: wallets.publicKeys.SOL },
    });
  }

  const token = await createSession(walletId);
  await prisma.session.create({
    data: { walletId, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
  });
  const response = NextResponse.json({ walletId });
  response.cookies.set("ult_session", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 24 * 60 * 60,
  });
  return response;
}
