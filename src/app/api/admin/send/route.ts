import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { deriveWallet } from "@/lib/crypto/derivation";
import { adminSendIdempotencyKey, SignedPayload } from "@/lib/ledger";
import { submitLedgerTransaction, getNextNonce } from "@/lib/ledger-engine";
import { FEES, NETWORK } from "@/lib/constants";
import { getAdminMnemonic } from "@/lib/platform";
import { signTreasuryPayload, treasuryAddress } from "@/lib/treasury";
import { isChainCompatible, validateAddress } from "@/lib/address";
import { humanAmountToBase } from "@/lib/amount";
import { ASSET_METADATA, SUPPORTED_ASSETS } from "@/lib/asset-metadata";

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = z.object({
    to: z.string(),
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
  const recipient = await prisma.wallet.findUnique({ where: { address: body.data.to } });
  if (!recipient) return NextResponse.json({ error: "Recipient is not registered on the internal ledger. External transfers are not supported." }, { status: 404 });
  if (recipient.frozen) return NextResponse.json({ error: "Recipient wallet is frozen" }, { status: 403 });

  const mnemonic = getAdminMnemonic();
  const treasury = await deriveWallet(mnemonic);
  const chain = ASSET_METADATA[body.data.asset].chain;
  if (!isChainCompatible(chain, recipient.chain) || !validateAddress(chain, recipient.address)) {
    return NextResponse.json({ error: `Recipient address is not compatible with ${chain}` }, { status: 400 });
  }
  const from = treasuryAddress(treasury, chain);
  const nonce = await getNextNonce(prisma, from, body.data.asset);
  const payload: SignedPayload = {
    network: NETWORK,
    chain: chain as SignedPayload["chain"],
    from,
    to: recipient.address,
    asset: body.data.asset,
    amountBase,
    feeBase: FEES[body.data.asset],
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
        asset: body.data.asset,
        nonce,
        to: recipient.address,
        amountBase,
      }),
      type: "ADMIN_SEND",
    });
    await prisma.auditLog.create({
      data: { actorWalletId: walletId!, action: "ADMIN_SEND", meta: { asset: body.data.asset, amount: body.data.amount, amountBase, to: recipient.address, simHash: result.simHash } },
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Send failed" }, { status: 400 });
  }
}
