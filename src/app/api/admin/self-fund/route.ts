import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { deriveWallet } from "@/lib/crypto/derivation";
import { getAdminMnemonic } from "@/lib/platform";
import { treasuryAddress, signTreasuryPayload } from "@/lib/treasury";
import { adminSendIdempotencyKey, SignedPayload } from "@/lib/ledger";
import { submitLedgerTransaction, getNextNonce } from "@/lib/ledger-engine";
import { FEES, NETWORK } from "@/lib/constants";

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = z.object({
    asset: z.enum(["ETH", "BTC", "SOL", "CRO", "USDC"]),
    amountBase: z.string().regex(/^\d+$/),
  }).safeParse(await request.json());
  if (!body.success || BigInt(body.data.amountBase) <= 0n) return NextResponse.json({ error: "Invalid amount" }, { status: 400 });

  const asset = body.data.asset;
  const chain = asset === "USDC" ? "ETH" : asset;
  const target = await prisma.wallet.findFirst({ where: { walletId: walletId!, chain } });
  if (!target) return NextResponse.json({ error: "Admin wallet chain address is unavailable" }, { status: 404 });
  const treasury = await deriveWallet(getAdminMnemonic());
  const from = treasuryAddress(treasury, chain);
  const nonce = await getNextNonce(prisma, from, asset);
  const payload: SignedPayload = {
    network: NETWORK,
    chain: chain as SignedPayload["chain"],
    from,
    to: target.address,
    asset,
    amountBase: body.data.amountBase,
    feeBase: FEES[asset],
    nonce,
    ts: new Date().toISOString(),
  };
  const signature = await signTreasuryPayload(treasury, payload);
  try {
    const result = await submitLedgerTransaction(prisma, {
      payload,
      signature,
      idempotencyKey: adminSendIdempotencyKey({
        actorWalletId: walletId!,
        chain,
        asset,
        nonce,
        to: target.address,
        amountBase: body.data.amountBase,
      }),
      type: "ADMIN_SEND",
    });
    await prisma.auditLog.create({
      data: { actorWalletId: walletId!, action: "ADMIN_SELF_FUND", meta: { asset, amountBase: body.data.amountBase } },
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Funding failed" }, { status: 400 });
  }
}
