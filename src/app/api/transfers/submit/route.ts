import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { submitLedgerTransaction } from "@/lib/ledger-engine";
import { verifySenderSignature, SignedPayload } from "@/lib/ledger";
import { FEES } from "@/lib/constants";
import { ASSET_DECIMALS } from "@/lib/constants";

function humanAmountToBase(value: string, asset: keyof typeof ASSET_DECIMALS): string {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) throw new Error("Enter a valid amount");
  const [whole, fraction = ""] = normalized.split(".");
  const decimals = ASSET_DECIMALS[asset];
  if (fraction.length > decimals) throw new Error(`Maximum ${decimals} decimal places`);
  const base = `${whole}${fraction.padEnd(decimals, "0")}`.replace(/^0+(?=\d)/, "");
  if (BigInt(base) <= 0n) throw new Error("Amount must be positive");
  return base;
}

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  if (!walletId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = z.object({
    payload: z.object({
      network: z.literal("ult-demo-1"),
      chain: z.enum(["ETH", "CRO", "BTC", "SOL"]),
      from: z.string(),
      to: z.string(),
      asset: z.enum(["ETH", "BTC", "SOL", "CRO", "USDC"]),
      amountBase: z.string(),
      feeBase: z.string(),
      nonce: z.number().int().positive(),
      ts: z.string(),
    }),
    signature: z.string(),
    idempotencyKey: z.string().min(1),
    amount: z.string().optional(),
  }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid transfer" }, { status: 400 });
  const payload = body.data.payload as SignedPayload;
  if (body.data.amount !== undefined) {
    try {
      const authoritativeAmountBase = humanAmountToBase(body.data.amount, payload.asset);
      if (payload.amountBase !== authoritativeAmountBase) {
        return NextResponse.json({ error: "Invalid transfer" }, { status: 400 });
      }
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid amount" }, { status: 400 });
    }
  }
  const settingDelegate = "platformSetting" in prisma ? prisma.platformSetting : null;
  const transferLock = settingDelegate
    ? await settingDelegate.findUnique({ where: { key: "transfer_locked" } })
    : null;
  if (transferLock?.value === "true") return NextResponse.json({ error: "Transfer failed" }, { status: 423 });

  const senderWallet = await prisma.wallet.findUnique({ where: { address: payload.from } });
  if (!senderWallet || senderWallet.walletId !== walletId) return NextResponse.json({ error: "Sender address is not yours" }, { status: 403 });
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
