import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { getNextNonce } from "@/lib/ledger-engine";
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
    from: z.string(),
    to: z.string(),
    asset: z.enum(["ETH", "BTC", "SOL", "CRO", "USDC"]),
    amount: z.string().optional(),
  }).safeParse(await request.json());
  if (!body.success) return NextResponse.json({ error: "Invalid quote" }, { status: 400 });
  try {
    const settingDelegate = "platformSetting" in prisma ? prisma.platformSetting : null;
    const setting = settingDelegate
      ? await settingDelegate.findUnique({ where: { key: "transfer_locked" } })
      : null;
    if (setting?.value === "true") return NextResponse.json({ error: "Transfer failed" }, { status: 423 });
  } catch {
    return NextResponse.json({ error: "Transfer failed" }, { status: 423 });
  }
  let amountBase: string | undefined;
  if (body.data.amount !== undefined) {
    try {
      amountBase = humanAmountToBase(body.data.amount, body.data.asset);
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid amount" }, { status: 400 });
    }
  }
  const nonce = await getNextNonce(prisma, body.data.from, body.data.asset);
  return NextResponse.json({ feeBase: FEES[body.data.asset], nonce, network: "ult-demo-1", amountBase });
}
