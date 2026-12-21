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
import { compatibleWalletChains } from "@/lib/address";
import { humanAmountToBase } from "@/lib/amount";
import { ASSET_METADATA, SUPPORTED_ASSETS } from "@/lib/asset-metadata";

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = z.object({
    asset: z.enum(SUPPORTED_ASSETS),
    amount: z.string(),
  }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  let amountBase: string;
  try {
    amountBase = humanAmountToBase(body.data.amount, body.data.asset);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid amount" }, { status: 400 });
  }

  const asset = body.data.asset;
  const chain = ASSET_METADATA[asset].chain;
  const target = await prisma.wallet.findFirst({
    where: { walletId: walletId!, chain: { in: compatibleWalletChains(chain) } },
  });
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
    amountBase,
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
        amountBase,
      }),
      type: "ADMIN_SEND",
    });
    await prisma.auditLog.create({
      data: { actorWalletId: walletId!, action: "ADMIN_SELF_FUND", meta: { asset, amountBase } },
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Funding failed" }, { status: 400 });
  }
}
