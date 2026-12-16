"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function AdminPage() {
  const [overview, setOverview] = useState<{ users:number; wallets:number; transactions:number } | null>(null);
  const [reconcile, setReconcile] = useState<{ pass:boolean; results:Array<{asset:string;ok:boolean}> } | null>(null);
  const [asset, setAsset] = useState("ETH");
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState("");

  async function refresh() {
    const response = await fetch("/api/admin/overview");
    if (response.ok) setOverview(await response.json());
  }
  useEffect(() => {
    void (async () => { await refresh(); })();
  }, []);

  async function send() {
    const response = await fetch("/api/admin/send", {
      method:"POST", headers:{ "Content-Type":"application/json" },
      body:JSON.stringify({ to:address, asset, amountBase:amount }),
    });
    const data = await response.json();
    setMessage(response.ok ? `Submitted ${data.simHash}` : data.error);
  }
  async function reconcileSupply() {
    const response = await fetch("/api/admin/reconcile");
    setReconcile(await response.json());
  }

  return (
    <main style={{ minHeight:"100vh", padding:"32px clamp(20px,6vw,80px)" }}>
      <Link href="/" style={{ color:"#86A9FF" }}>← Wallet</Link><h1>Admin Console</h1>
      <section className="card" style={{ padding:20, marginBottom:16 }}>
        <h3>Overview</h3>
        {overview ? <p>{overview.users} wallets · {overview.wallets} chains · {overview.transactions} transactions</p> : <p>Forbidden or sign in as seeded admin.</p>}
        <button className="btn-secondary" onClick={reconcileSupply}>Run reconciliation</button>
        {reconcile && <p style={{ color:reconcile.pass ? "#16C784" : "#EA3943" }}>{reconcile.pass ? "PASS" : "FAIL"} · {reconcile.results.map((item) => `${item.asset}:${item.ok ? "PASS" : "FAIL"}`).join(" ")}</p>}
      </section>
      <section className="card" style={{ maxWidth:560, padding:20 }}>
        <h3>Treasury send</h3>
        <select className="input" value={asset} onChange={(event) => setAsset(event.target.value)}>{["ETH","BTC","SOL","CRO","USDC"].map((name) => <option key={name}>{name}</option>)}</select>
        <input className="input" style={{ marginTop:10 }} value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Generated demo address" />
        <input className="input" style={{ marginTop:10 }} value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Amount in base units" />
        <button className="btn" style={{ width:"100%", marginTop:12 }} onClick={send}>Sign treasury send</button>
        {message && <p>{message}</p>}
      </section>
      <div className="simulation">SIMULATION · NO REAL FUNDS</div>
    </main>
  );
}
