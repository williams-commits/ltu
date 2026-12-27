import Link from "next/link";
import { APP_BASE_PATH } from "@/lib/app-path";
export const instant = false;

async function prices() {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const response = await fetch(new URL(`${APP_BASE_PATH}/api/prices`, baseUrl), { cache:"no-store" });
  return response.ok ? response.json() : { source:"static-fallback", prices:{} };
}

export default async function MarketsPage() {
  const data = await prices();
  return (
    <main style={{ minHeight:"100vh", padding:"32px clamp(20px,6vw,80px)" }}>
      <Link href="/" style={{ color:"#86A9FF" }}>← Wallet</Link><h1>Markets</h1><span className="pill">Market data · {data.source}</span>
      <div style={{ display:"grid", gap:10, marginTop:24 }}>{["ETH","BTC","SOL","CRO","USDC"].map((asset) => <div className="card" key={asset} style={{ display:"flex", justifyContent:"space-between", padding:18 }}><strong>{asset}</strong><span>${data.prices[asset]}</span></div>)}</div>
      <div className="ledger-disclosure-badge">Ult NETWORK</div>
    </main>
  );
}
