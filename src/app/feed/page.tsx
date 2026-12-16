import Link from "next/link";
export const instant = false;

export default async function FeedPage() {
  const response = await fetch(`${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/feed`, { cache:"no-store" });
  const data = response.ok ? await response.json() : { feed:[] };
  return (
    <main style={{ minHeight:"100vh", padding:"32px clamp(20px,6vw,80px)" }}>
      <Link href="/" style={{ color:"#86A9FF" }}>← Wallet</Link><h1>Demo Network Feed</h1>
      <div style={{ display:"grid", gap:10 }}>{data.feed.map((tx: { simHash:string; fromHandle:string|null; toHandle:string|null; asset:string; amountBase:string; type:string }) => <a className="card" href={`/terminal/tx/${tx.simHash}`} key={tx.simHash} style={{ color:"white", textDecoration:"none", padding:16 }}><strong>{tx.fromHandle ?? "short address"}</strong> → <strong>{tx.toHandle ?? "short address"}</strong><div style={{ color:"#AEB5C2", marginTop:6 }}>{tx.asset} · {tx.amountBase} base units · {tx.type}</div></a>)}</div>
      <div className="simulation">SIMULATION · NO REAL FUNDS</div>
    </main>
  );
}
