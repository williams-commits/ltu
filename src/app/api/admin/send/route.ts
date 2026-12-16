import { NextRequest, NextResponse } from "next/server";
import { Wallet as EthersWallet } from "ethers";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { deriveWallet } from "@/lib/crypto/derivation";
import { canonicalPayload, SignedPayload } from "@/lib/ledger";
import { submitLedgerTransaction, getNextNonce } from "@/lib/ledger-engine";
import { FEES, NETWORK } from "@/lib/constants";
import { getAdminMnemonic } from "@/lib/platform";

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = z.object({
    to: z.string(),
    asset: z.enum(["ETH", "BTC", "SOL", "CRO", "USDC"]),
    amountBase: z.string(),
  }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const recipient = await prisma.wallet.findUnique({ where: { address: body.data.to } });
  if (!recipient) return NextResponse.json({ error: "Address not on demo network — external sends disabled in simulation." }, { status: 404 });
  if (recipient.frozen) return NextResponse.json({ error: "Recipient wallet is frozen" }, { status: 403 });

  const mnemonic = getAdminMnemonic();
  const treasury = await deriveWallet(mnemonic);
  const chain = body.data.asset === "USDC" ? "ETH" : body.data.asset;
  const nonce = await getNextNonce(prisma, "ADMIN_TREASURY", body.data.asset);
  const payload: SignedPayload = {
    network: NETWORK,
    chain: chain as SignedPayload["chain"],
    from: "ADMIN_TREASURY",
    to: recipient.address,
    asset: body.data.asset,
    amountBase: body.data.amountBase,
    feeBase: FEES[body.data.asset],
    nonce,
    ts: new Date().toISOString(),
  };
  const signer = new EthersWallet(treasury.eth.privateKey);
  const signature = await signer.signMessage(canonicalPayload(payload));
  try {
    const result = await submitLedgerTransaction(prisma, {
      payload,
      signature,
      idempotencyKey: `admin:${walletId}:${payload.nonce}:${recipient.address}:${body.data.amountBase}`,
      type: "ADMIN_SEND",
    });
    await prisma.auditLog.create({
      data: { actorWalletId: walletId!, action: "ADMIN_SEND", meta: { asset: body.data.asset, to: recipient.address, simHash: result.simHash } },
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Send failed" }, { status: 400 });
  }
}
