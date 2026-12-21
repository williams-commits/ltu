import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { getAdminMnemonic } from "@/lib/platform";
import { deriveWallet } from "@/lib/crypto/derivation";
import { SignedPayload } from "@/lib/ledger";
import { submitLedgerTransaction, getNextNonce } from "@/lib/ledger-engine";
import { FEES, NETWORK } from "@/lib/constants";
import { signTreasuryPayload, treasuryAddress } from "@/lib/treasury";
import { isChainCompatible, validateAddress } from "@/lib/address";
import { humanAmountToBase } from "@/lib/amount";
import { ASSET_METADATA, SUPPORTED_ASSETS } from "@/lib/asset-metadata";

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error:"Forbidden" }, { status:403 });
  const body = z.object({ rows: z.array(z.object({ address:z.string(), asset:z.enum(SUPPORTED_ASSETS), amount:z.string() })) }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error:"Invalid CSV rows" }, { status:400 });
  const treasury = await deriveWallet(getAdminMnemonic());
  const report = [];
  for (const row of body.data.rows) {
    try {
      const amountBase = humanAmountToBase(row.amount, row.asset);
      const recipient = await prisma.wallet.findUnique({ where:{ address:row.address } });
      if (!recipient || recipient.frozen) throw new Error(recipient ? "Wallet frozen" : "Recipient is not registered on the internal ledger");
      const chain = ASSET_METADATA[row.asset].chain;
      if (!isChainCompatible(chain, recipient.chain) || !validateAddress(chain, recipient.address)) {
        throw new Error(`Recipient address is not compatible with ${chain}`);
      }
      const from = treasuryAddress(treasury, chain);
      const nonce = await getNextNonce(prisma, from, row.asset);
      const payload: SignedPayload = {
        network:NETWORK, chain:chain as SignedPayload["chain"], from, to:row.address,
        asset:row.asset, amountBase, feeBase:FEES[row.asset], nonce, ts:new Date().toISOString(),
      };
      const signature = await signTreasuryPayload(treasury, payload);
      const result = await submitLedgerTransaction(prisma, {
        payload, signature, idempotencyKey:`airdrop:${walletId}:${chain}:${row.asset}:${nonce}:${row.address}:${amountBase}`, type:"ADMIN_SEND",
      });
      report.push({ address:row.address, ok:true, simHash:result.simHash });
    } catch (error) {
      report.push({ address:row.address, ok:false, error:error instanceof Error ? error.message : "Failed" });
    }
  }
  await prisma.auditLog.create({ data:{ actorWalletId:walletId!, action:"ADMIN_AIRDROP", meta:{ report } } });
  return NextResponse.json({ report });
}
