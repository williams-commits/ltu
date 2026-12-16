import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const fallback = { ETH: 3521, BTC: 96420, SOL: 198, CRO: 0.12, USDC: 1 };

export async function GET() {
  const cached = await prisma.priceCache.findUnique({ where: { id: "coingecko-60s" } });
  if (cached && cached.updatedAt.getTime() > Date.now() - 60_000) {
    return NextResponse.json({ source: "cache", prices: cached.prices });
  }
  try {
    const response = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=ethereum,bitcoin,solana,cronos,usd-coin&vs_currencies=usd", {
      next: { revalidate: 60 },
    });
    if (!response.ok) throw new Error("CoinGecko unavailable");
    const data = await response.json();
    const prices = {
      ETH: data.ethereum?.usd ?? fallback.ETH,
      BTC: data.bitcoin?.usd ?? fallback.BTC,
      SOL: data.solana?.usd ?? fallback.SOL,
      CRO: data.cronos?.usd ?? fallback.CRO,
      USDC: 1,
    };
    await prisma.priceCache.upsert({
      where: { id: "coingecko-60s" },
      update: { prices },
      create: { id: "coingecko-60s", prices },
    });
    return NextResponse.json({ source: "coingecko", prices });
  } catch {
    return NextResponse.json({ source: "static-fallback", prices: fallback });
  }
}
