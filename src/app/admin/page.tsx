"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { decryptKeystore, loadLocalKeystore } from "@/lib/client/keystore";

export default function AdminPage() {
  const [overview, setOverview] = useState<{ users:number; wallets:number; transactions:number } | null>(null);
  const [reconcile, setReconcile] = useState<{ pass:boolean; results:Array<{asset:string;ok:boolean}> } | null>(null);
  const [asset, setAsset] = useState("ETH");
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState("");
  const [passcode, setPasscode] = useState("");

  async function refresh() {
    const response = await fetch("/api/admin/overview");
    if (response.ok) setOverview(await response.json());
  }
  useEffect(() => {
    void (async () => { await refresh(); })();
  }, []);

  async function send() {
    if (!/^\d{6}$/.test(passcode)) {
      setMessage("Re-enter the 6-digit local wallet passcode.");
      return;
    }
    const keystore = await loadLocalKeystore();
    if (!keystore) {
      setMessage("The seeded admin keystore is not available on this device.");
      return;
    }
    try {
      await decryptKeystore(passcode, keystore);
    } catch {
      setMessage("Incorrect passcode.");
      return;
    }
    const response = await fetch("/api/admin/send", {
      method:"POST", headers:{ "Content-Type":"application/json" },
      body:JSON.stringify({ to:address, asset, amountBase:amount }),
    });
    const data = await response.json();
    setMessage(response.ok ? `Submitted ${data.simHash}` : data.error);
  }
  async function reconcileSupply() {
    const response = await fetch("/api/admin/reconcile");
    const data = await response.json();
    if (!response.ok) {
      setMessage(data.error ?? "Reconciliation is restricted to the admin wallet.");
      setReconcile(null);
      return;
    }
    setReconcile({
      pass: data.pass === true,
      results: Array.isArray(data.results) ? data.results : [],
    });
  }

  return (
    <main className="admin-console">
      <header className="admin-header">
        <Link href="/" className="admin-back">← <span>Wallet</span></Link>
        <h1>Admin Console</h1>
        <span className="admin-badge">SIMULATION · NO REAL FUNDS</span>
      </header>
      <section className="admin-panel">
        <div className="admin-panel-heading"><h2>Overview</h2><span className="network-dot" /></div>
        {overview ? <p>{overview.users} wallets · {overview.wallets} chains · {overview.transactions} transactions</p> : <p>Forbidden or sign in as seeded admin.</p>}
        <button className="admin-secondary" onClick={reconcileSupply}>Run reconciliation</button>
        {reconcile && (
          <p className={reconcile.pass ? "reconcile-pass" : "reconcile-fail"}>
            {reconcile.pass ? "PASS" : "FAIL"}
            {reconcile.results.length > 0 &&
              ` · ${reconcile.results.map((item) => `${item.asset}:${item.ok ? "PASS" : "FAIL"}`).join(" ")}`}
          </p>
        )}
      </section>
      <section className="admin-panel admin-send-panel">
        <div className="admin-panel-heading"><h2>Treasury send</h2></div>
        <label className="admin-label">Asset
          <select className="admin-input" value={asset} onChange={(event) => setAsset(event.target.value)}>{["ETH","BTC","SOL","CRO","USDC"].map((name) => <option key={name}>{name}</option>)}</select>
        </label>
        <label className="admin-label">Recipient
          <input className="admin-input" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Generated demo address" />
        </label>
        <label className="admin-label">Amount
          <input className="admin-input" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Amount in base units" inputMode="numeric" />
        </label>
        <label className="admin-label">Admin passcode
          <input className="admin-input" value={passcode} onChange={(event) => setPasscode(event.target.value.replace(/\D/g, ""))} placeholder="6-digit passcode" type="password" inputMode="numeric" maxLength={6} />
        </label>
        <button className="admin-primary" onClick={send}>Sign treasury send</button>
        {message && <p className="admin-message">{message}</p>}
      </section>
    </main>
  );
}
