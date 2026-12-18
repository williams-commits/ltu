import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const setting = await prisma.platformSetting.findUnique({ where: { key: "wallet_creation_method" } });
  return NextResponse.json({
    walletCreationMethod: setting?.value === "passcode" ? "passcode" : "mnemonic",
  });
}
