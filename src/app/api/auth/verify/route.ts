import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { verifyMessage } from "ethers";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSession, tokenHash } from "@/lib/session";
import { deriveWallet } from "@/lib/crypto/derivation";
import { assertWalletRecoveryConfigured, encryptWalletRecovery } from "@/lib/server/wallet-recovery";

const walletSchema = z.object({
  ETH: z.string(),
  CRO: z.string(),
  BTC: z.string(),
  SOL: z.string(),
  TRX: z.string(),
  DOGE: z.string(),
  LTC: z.string(),
  XRP: z.string(),
  publicKeys: z.object({
    ETH: z.string(),
    CRO: z.string(),
    BNB: z.string(),
    BTC: z.string(),
    SOL: z.string(),
    TRX: z.string(),
    DOGE: z.string(),
    LTC: z.string(),
    XRP: z.string(),
  }),
});

export async function POST(request: NextRequest) {
  const body = z.object({
    message: z.string(),
    signature: z.string(),
    recoveryPhrase: z.string().min(12).max(200),
    wallets: walletSchema,
  }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  let parsed: { address: string; nonce: string; expiresAt: string };
  try {
    parsed = z.object({
      address: z.string(),
      nonce: z.string(),
      expiresAt: z.string(),
    }).parse(JSON.parse(body.data.message));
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

  let derived: Awaited<ReturnType<typeof deriveWallet>>;
  try {
    derived = await deriveWallet(body.data.recoveryPhrase);
  } catch {
    return NextResponse.json({ error: "Invalid recovery phrase" }, { status: 400 });
  }
  const { wallets } = body.data;
  const addressesMatch =
    derived.eth.address.toLowerCase() === wallets.ETH.toLowerCase() &&
    derived.cro.address.toLowerCase() === wallets.CRO.toLowerCase() &&
    derived.btc.address === wallets.BTC &&
    derived.sol.address === wallets.SOL &&
    derived.trx.address === wallets.TRX &&
    derived.doge.address === wallets.DOGE &&
    derived.ltc.address === wallets.LTC &&
    derived.xrp.address === wallets.XRP;
  const publicKeysMatch =
    derived.eth.publicKey === wallets.publicKeys.ETH &&
    derived.cro.publicKey === wallets.publicKeys.CRO &&
    derived.bnb.publicKey === wallets.publicKeys.BNB &&
    derived.btc.publicKey === wallets.publicKeys.BTC &&
    derived.sol.publicKey === wallets.publicKeys.SOL &&
    derived.trx.publicKey === wallets.publicKeys.TRX &&
    derived.doge.publicKey === wallets.publicKeys.DOGE &&
    derived.ltc.publicKey === wallets.publicKeys.LTC &&
    derived.xrp.publicKey === wallets.publicKeys.XRP;
  if (!addressesMatch || !publicKeysMatch || derived.eth.address.toLowerCase() !== challenge.address.toLowerCase()) {
    return NextResponse.json({ error: "Recovery phrase does not match the challenged wallet" }, { status: 401 });
  }
  try {
    assertWalletRecoveryConfigured();
  } catch {
    return NextResponse.json({ error: "Wallet recovery is not configured on this server" }, { status: 503 });
  }

  const walletId = createHash("sha256").update(`ult-demo-1:${wallets.ETH.toLowerCase()}`).digest("hex");
  const recoveryBackup = encryptWalletRecovery(walletId, body.data.recoveryPhrase);
  const consumed = await prisma.challenge.updateMany({
    where: { nonce: challenge.nonce, used: false, expiresAt: { gt: new Date() } },
    data: { used: true },
  });
  if (consumed.count !== 1) {
    return NextResponse.json({ error: "Challenge expired or replayed" }, { status: 401 });
  }

  await prisma.user.upsert({
    where: { walletId },
    update: {},
    create: { walletId },
  });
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
  for (const wallet of [
    { chain: "TRON" as const, address: wallets.TRX, path: derived.trx.path, publicKey: wallets.publicKeys.TRX },
    { chain: "DOGE" as const, address: wallets.DOGE, path: derived.doge.path, publicKey: wallets.publicKeys.DOGE },
    { chain: "LTC" as const, address: wallets.LTC, path: derived.ltc.path, publicKey: wallets.publicKeys.LTC },
    { chain: "XRP" as const, address: wallets.XRP, path: derived.xrp.path, publicKey: wallets.publicKeys.XRP },
  ]) {
    await prisma.wallet.upsert({
      where: { address: wallet.address },
      update: { walletId, chain: wallet.chain, derivationPath: wallet.path, publicKey: wallet.publicKey },
      create: {
        walletId,
        chain: wallet.chain,
        address: wallet.address,
        derivationPath: wallet.path,
        publicKey: wallet.publicKey,
      },
    });
  }
  await prisma.walletRecoveryBackup.upsert({
    where: { walletId },
    update: recoveryBackup,
    create: { walletId, ...recoveryBackup },
  });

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
