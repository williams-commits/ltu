import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { submitLedgerTransaction } from "@/lib/ledger-engine";
import { ASSET_METADATA, SUPPORTED_ASSETS } from "@/lib/asset-metadata";
import { verifySenderSignature, SignedPayload } from "@/lib/ledger";
import { FEES, SUPPORTED_CHAINS } from "@/lib/constants";
import { humanAmountToBase } from "@/lib/amount";
import { compatibleWalletChains } from "@/lib/address";

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  if (!walletId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = z.object({
    payload: z.object({
      network: z.literal("ult-demo-1"),
      chain: z.enum(SUPPORTED_CHAINS),
      from: z.string(),
      to: z.string(),
      asset: z.enum(SUPPORTED_ASSETS),
      amountBase: z.string(),
      feeBase: z.string(),
      nonce: z.number().int().positive(),
      ts: z.string(),
    }),
    signature: z.string(),
    idempotencyKey: z.string().min(1),
    amount: z.string(),
  }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid transfer" }, { status: 400 });
  const payload = body.data.payload as SignedPayload;
  if (ASSET_METADATA[payload.asset].chain !== payload.chain) {
    return NextResponse.json({ error: "Asset and network do not match" }, { status: 400 });
  }
  try {
    const authoritativeAmountBase = humanAmountToBase(body.data.amount, payload.asset);
    if (payload.amountBase !== authoritativeAmountBase) {
      return NextResponse.json({ error: "Invalid transfer" }, { status: 400 });
    }
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid amount" }, { status: 400 });
  }
  const settingDelegate = "platformSetting" in prisma ? prisma.platformSetting : null;
  const transferLock = settingDelegate
    ? await settingDelegate.findUnique({ where: { key: "transfer_locked" } })
    : null;
  if (transferLock?.value === "true") return NextResponse.json({ error: "Transfer failed" }, { status: 423 });

  const senderWallet = await prisma.wallet.findUnique({ where: { address: payload.from } });
  if (
    !senderWallet ||
    senderWallet.walletId !== walletId ||
    !compatibleWalletChains(payload.chain).includes(senderWallet.chain)
  ) return NextResponse.json({ error: "Sender address is not yours on this network" }, { status: 403 });
  const recipientWallet = await prisma.wallet.findUnique({ where: { address: payload.to } });
  if (!recipientWallet) return NextResponse.json({ error: "Recipient is not on the ULT Network." }, { status: 404 });
  if (senderWallet.address === recipientWallet.address) return NextResponse.json({ error: "Self-send is disabled" }, { status: 400 });
  if (senderWallet.frozen || recipientWallet.frozen) return NextResponse.json({ error: "Wallet is frozen" }, { status: 403 });
  if (payload.feeBase !== FEES[payload.asset]) return NextResponse.json({ error: "Invalid fee" }, { status: 400 });
  if (!verifySenderSignature(payload, body.data.signature, payload.from, senderWallet.publicKey)) {
    return NextResponse.json({ error: "Tampered payload or wrong signer" }, { status: 401 });
  }

  try {
    const result = await submitLedgerTransaction(prisma, {
      payload,
      signature: body.data.signature,
      idempotencyKey: body.data.idempotencyKey,
      type: "TRANSFER",
    });
    await prisma.auditLog.create({
      data: { actorWalletId: walletId, action: "TRANSFER_SUBMIT", meta: { simHash: result.simHash } },
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Transfer failed" }, { status: 400 });
  }
}
