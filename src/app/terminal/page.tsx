import Link from "next/link";
export const instant = false;

async function getBlocks() {
  const response = await fetch(`${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/explorer/blocks`, { cache: "no-store" });
  return response.ok ? response.json() : { blocks: [] };
}

export default async function TerminalPage() {
  const { blocks } = await getBlocks();
  return (
    <main style={{ minHeight:"100vh", background:"#090B0F", padding:28 }}>
      <div style={{ display:"flex", justifyContent:"space-between" }}><h1>Demo Terminal</h1><Link href="/" style={{ color:"#86A9FF" }}>← Wallet</Link></div>
      <div style={{ display:"grid", gridTemplateColumns:"260px 1fr", gap:16 }}>
        <section className="card" style={{ padding:16 }}><h3>Latest SimBlocks</h3>{blocks.map((block: { id:string; chain:string; height:number; hash:string }) => <div key={block.id} style={{ borderTop:"1px solid rgba(255,255,255,.06)", padding:"10px 0" }}><strong>{block.chain} #{block.height}</strong><div style={{ fontSize:11, color:"#8C94A3", wordBreak:"break-all" }}>{block.hash}</div></div>)}</section>
        <section className="card" style={{ padding:16 }}><h3>Ledger</h3><p style={{ color:"#AEB5C2" }}>Open a transaction from Wallet activity to inspect payload, signature, journal entries, and confirmations.</p></section>
      </div>
      <div className="simulation">SIMULATION · NO REAL FUNDS</div>
    </main>
  );
}
