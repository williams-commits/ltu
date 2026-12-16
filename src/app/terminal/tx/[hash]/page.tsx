import Link from "next/link";
export const instant = false;

export default async function TransactionPage({ params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  const response = await fetch(`${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/explorer/tx/${hash}`, { cache:"no-store" });
  const data = await response.json();
  const tx = data.transaction;
  if (!tx) return <main style={{ padding:40 }}>Transaction not found</main>;
  return (
    <main style={{ minHeight:"100vh", padding:28 }}>
      <Link href="/terminal" style={{ color:"#86A9FF" }}>← Demo Terminal</Link>
      <h1>sim transaction</h1>
      <section className="card" style={{ padding:20 }}>
        <p><strong>Status:</strong> {tx.status} · confirmations {tx.confirmations}</p>
        <p><strong>Hash:</strong> <code>{tx.simHash}</code></p>
        <p><strong>Payload:</strong></p><pre style={{ overflow:"auto", background:"#0D1016", padding:12 }}>{tx.signedPayload}</pre>
        <p><strong>Signature:</strong></p><code style={{ wordBreak:"break-all" }}>{tx.signature}</code>
        <h3>Journal entries</h3>
        {tx.entries.map((entry: { id:string; amountBase:string; asset:string }) => <div key={entry.id} style={{ borderTop:"1px solid rgba(255,255,255,.06)", padding:8 }}>{entry.asset} · {entry.amountBase}</div>)}
      </section>
      <div className="simulation">SIMULATION · NO REAL FUNDS</div>
    </main>
  );
}
