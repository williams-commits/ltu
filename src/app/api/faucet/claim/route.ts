import { NextRequest, NextResponse } from "next/server";
import { Wallet as EthersWallet } from "ethers";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { deriveWallet } from "@/lib/crypto/derivation";
import { submitLedgerTransaction, getNextNonce } from "@/lib/ledger-engine";
import { canonicalPayload, SignedPayload } from "@/lib/ledger";
import { NETWORK } from "@/lib/constants";
import { getAdminMnemonic } from "@/lib/platform";
import { consumeRateLimit } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  if (!walletId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!consumeRateLimit(`faucet:${walletId}`, 5, 60_000)) {
    return NextResponse.json({ error: "Too many faucet requests" }, { status: 429 });
  }
  const body = z.object({ asset: z.enum(["ETH", "BTC", "SOL", "CRO", "USDC"]) }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid asset" }, { status: 400 });

  const config = await prisma.faucetConfig.findUnique({ where: { asset: body.data.asset } });
  if (!config) return NextResponse.json({ error: "Faucet unavailable" }, { status: 500 });
  const last = await prisma.faucetClaim.findFirst({
    where: { walletId, asset: body.data.asset },
    orderBy: { claimedAt: "desc" },
  });
  if (last && last.claimedAt.getTime() + config.cooldownSec * 1000 > Date.now()) {
    return NextResponse.json({ error: "Faucet cooldown active", retryAt: new Date(last.claimedAt.getTime() + config.cooldownSec * 1000) }, { status: 429 });
  }

  const recipient = await prisma.wallet.findFirst({ where: { walletId, chain: body.data.asset === "USDC" ? "ETH" : body.data.asset } });
  if (!recipient) return NextResponse.json({ error: "Recipient wallet missing" }, { status: 400 });

  const mnemonic = getAdminMnemonic();
  const treasury = await deriveWallet(mnemonic);
  const chain = body.data.asset === "USDC" ? "ETH" : body.data.asset;
  const nonce = await getNextNonce(prisma, "FAUCET_TREASURY", body.data.asset);
  const payload: SignedPayload = {
    network: NETWORK,
    chain: chain as SignedPayload["chain"],
    from: "FAUCET_TREASURY",
    to: recipient.address,
    asset: body.data.asset,
    amountBase: config.dripBase,
    feeBase: "0",
    nonce,
    ts: new Date().toISOString(),
  };
  const signer = new EthersWallet(treasury.eth.privateKey);
  const signature = await signer.signMessage(canonicalPayload(payload));

  const result = await submitLedgerTransaction(prisma, {
    payload,
    signature,
    idempotencyKey: `faucet:${walletId}:${body.data.asset}:${nonce}`,
    type: "FAUCET",
  });
  await prisma.faucetClaim.create({ data: { walletId, asset: body.data.asset } });
  await prisma.auditLog.create({
    data: { actorWalletId: walletId, action: "FAUCET_CLAIM", meta: { asset: body.data.asset, simHash: result.simHash } },
  });
  return NextResponse.json(result);
}
