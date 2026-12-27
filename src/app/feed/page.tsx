import Link from "next/link";
import { APP_BASE_PATH } from "@/lib/app-path";
export const instant = false;

export default async function FeedPage() {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const response = await fetch(new URL(`${APP_BASE_PATH}/api/feed`, baseUrl), { cache:"no-store" });
  const data = response.ok ? await response.json() : { feed:[] };
  return (
    <main style={{ minHeight:"100vh", padding:"32px clamp(20px,6vw,80px)" }}>
      <Link href="/" style={{ color:"#86A9FF" }}>← Wallet</Link><h1>Ledger Feed</h1>
      <div style={{ display:"grid", gap:10 }}>{data.feed.map((tx: { simHash:string; fromHandle:string|null; toHandle:string|null; asset:string; amountBase:string; type:string }) => <Link className="card" href={`/terminal/tx/${tx.simHash}`} key={tx.simHash} style={{ color:"white", textDecoration:"none", padding:16 }}><strong>{tx.fromHandle ?? "short address"}</strong> → <strong>{tx.toHandle ?? "short address"}</strong><div style={{ color:"#AEB5C2", marginTop:6 }}>{tx.asset} · {tx.amountBase} base units · {tx.type}</div></Link>)}</div>
      <div className="ledger-disclosure-badge">Ult NETWORK</div>
    </main>
  );
}
