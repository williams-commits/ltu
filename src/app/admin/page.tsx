"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { decryptKeystore, loadLocalKeystore } from "@/lib/client/keystore";

type AdminOverview = {
  users: number;
  wallets: number;
  transactions: number;
  treasury: Record<string, string>;
};
type ReconcileResult = { asset: string; ok: boolean };
type AuditEntry = {
  id: string;
  actorWalletId: string;
  action: string;
  meta: unknown;
  createdAt: string;
};
type AirdropRow = { address: string; asset: string; amountBase: string };
type ApiResult = { response: Response; data: Record<string, unknown> };

async function readApi(response: Response): Promise<ApiResult> {
  const data = await response.json().catch(() => ({}));
  return {
    response,
    data: data && typeof data === "object" ? data as Record<string, unknown> : {},
  };
}

function parseAirdropCsv(value: string): AirdropRow[] {
  const rows = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (rows[0]?.toLowerCase().replace(/\s/g, "") === "address,asset,amountbase") rows.shift();
  if (rows.length === 0) throw new Error("Add at least one recipient row.");
  return rows.map((row, index) => {
    const [address, asset, amountBase, ...extra] = row.split(",").map((field) => field.trim());
    if (extra.length > 0 || !address || !asset || !amountBase) {
      throw new Error(`CSV row ${index + 1} must contain address, asset, and amountBase.`);
    }
    if (!["ETH", "BTC", "SOL", "CRO", "USDC"].includes(asset)) {
      throw new Error(`CSV row ${index + 1} has an unsupported asset.`);
    }
    if (!/^\d+$/.test(amountBase) || BigInt(amountBase) <= 0n) {
      throw new Error(`CSV row ${index + 1} must use a positive integer base-unit amount.`);
    }
    return { address, asset, amountBase };
  });
}

export default function AdminPage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [reconcile, setReconcile] = useState<{ pass: boolean; results: ReconcileResult[] } | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [auditError, setAuditError] = useState("");
  const [asset, setAsset] = useState("ETH");
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [airdropCsv, setAirdropCsv] = useState("");
  const [freezeAddress, setFreezeAddress] = useState("");
  const [freeze, setFreeze] = useState(true);
  const [message, setMessage] = useState("");
  const [passcode, setPasscode] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const [{ response: overviewResponse, data: overviewData }, { response: auditResponse, data: auditData }] =
      await Promise.all([
        fetch("/api/admin/overview").then(readApi),
        fetch("/api/admin/audit").then(readApi),
      ]);
    if (overviewResponse.ok) setOverview(overviewData as unknown as AdminOverview);
    else setOverview(null);
    if (auditResponse.ok && Array.isArray(auditData.logs)) {
      setAuditLogs(auditData.logs as AuditEntry[]);
      setAuditError("");
    } else {
      setAuditLogs([]);
      setAuditError(String(auditData.error ?? "Could not load audit records."));
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  async function authorizeLocalAction(): Promise<boolean> {
    if (!/^\d{6}$/.test(passcode)) {
      setMessage("Enter the 6-digit local wallet passcode.");
      return false;
    }
    const keystore = await loadLocalKeystore();
    if (!keystore) {
      setMessage("The seeded admin keystore is not available on this device.");
      return false;
    }
    try {
      await decryptKeystore(passcode, keystore);
      setPasscode("");
      return true;
    } catch {
      setMessage("Incorrect passcode.");
      return false;
    }
  }

  async function send() {
    setBusy(true);
    setMessage("");
    try {
      if (!(await authorizeLocalAction())) return;
      const { response, data } = await fetch("/api/admin/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: address, asset, amountBase: amount }),
      }).then(readApi);
      if (response.ok && typeof data.simHash !== "string") {
        setMessage("Treasury send returned an invalid response.");
        return;
      }
      setMessage(response.ok ? `Submitted ${data.simHash}` : String(data.error ?? "Treasury send failed."));
      if (response.ok) {
        setAmount("");
        await refresh();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Treasury send failed.");
    } finally {
      setBusy(false);
    }
  }

  async function submitAirdrop() {
    setBusy(true);
    setMessage("");
    try {
      if (!(await authorizeLocalAction())) return;
      const rows = parseAirdropCsv(airdropCsv);
      const { response, data } = await fetch("/api/admin/airdrop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows }),
      }).then(readApi);
      if (!response.ok) {
        setMessage(String(data.error ?? "Airdrop failed."));
        return;
      }
      if (!Array.isArray(data.report) || data.report.length !== rows.length) {
        setMessage("Airdrop returned an incomplete report. Check the audit log before retrying.");
        await refresh();
        return;
      }
      const report = data.report as Array<{ address: string; ok: boolean; error?: string }>;
      const succeeded = report.filter((item) => item.ok).length;
      const failures = report.filter((item) => !item.ok);
      const failureDetails = failures.map((item) => `${item.address}: ${item.error ?? "failed"}`).join("; ");
      setMessage(`Airdrop complete: ${succeeded} succeeded, ${failures.length} failed.${failureDetails ? ` ${failureDetails}` : ""}`);
      if (failures.length === 0) setAirdropCsv("");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Airdrop failed.");
    } finally {
      setBusy(false);
    }
  }

  async function updateFreezeState() {
    setBusy(true);
    setMessage("");
    try {
      const { response, data } = await fetch("/api/admin/freeze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: freezeAddress.trim(), frozen: freeze }),
      }).then(readApi);
      setMessage(response.ok ? `Wallet ${freeze ? "frozen" : "unfrozen"}.` : String(data.error ?? "Wallet status update failed."));
      if (response.ok) {
        setFreezeAddress("");
        await refresh();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Wallet status update failed.");
    } finally {
      setBusy(false);
    }
  }

  async function reconcileSupply() {
    setBusy(true);
    setMessage("");
    try {
      const { response, data } = await fetch("/api/admin/reconcile").then(readApi);
      if (!response.ok) {
        setMessage(String(data.error ?? "Reconciliation is restricted to the admin wallet."));
        setReconcile(null);
        return;
      }
      setReconcile({
        pass: data.pass === true,
        results: Array.isArray(data.results) ? data.results as ReconcileResult[] : [],
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Reconciliation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function refreshAudit() {
    setBusy(true);
    try {
      const { response, data } = await fetch("/api/admin/audit").then(readApi);
      if (!response.ok) {
        setMessage(String(data.error ?? "Could not load audit records."));
        return;
      }
      setAuditLogs(Array.isArray(data.logs) ? data.logs as AuditEntry[] : []);
      setAuditError("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load audit records.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="admin-console">
      <header className="admin-header">
        <Link href="/" className="admin-back">← <span>Wallet</span></Link>
        <h1>Admin Console</h1>
        <span className="admin-badge">SIMULATION · NO REAL FUNDS</span>
      </header>
      {!overview && <p className="admin-message" role="status">Admin access required. Restore and sign in with the seeded admin wallet.</p>}
      <section className="admin-panel">
        <div className="admin-panel-heading"><h2>Overview</h2><span className="network-dot" /></div>
        {overview ? (
          <>
            <p>{overview.users} users · {overview.wallets} chain wallets · {overview.transactions} transactions</p>
            <div className="admin-treasury-list">
              {Object.entries(overview.treasury ?? {}).map(([symbol, balance]) =>
                <span key={symbol}><b>{symbol}</b><small>{balance} base units</small></span>,
              )}
            </div>
          </>
        ) : <p>Restricted to the seeded admin wallet.</p>}
        <button className="admin-secondary" disabled={busy} onClick={() => void reconcileSupply()}>Run reconciliation</button>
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
          <select className="admin-input" value={asset} onChange={(event) => setAsset(event.target.value)}>{["ETH", "BTC", "SOL", "CRO", "USDC"].map((name) => <option key={name}>{name}</option>)}</select>
        </label>
        <label className="admin-label">Recipient
          <input className="admin-input" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Generated demo address" />
        </label>
        <label className="admin-label">Amount (base units)
          <input className="admin-input" value={amount} onChange={(event) => setAmount(event.target.value.replace(/\D/g, ""))} placeholder="Positive integer" inputMode="numeric" />
        </label>
        <label className="admin-label">Admin passcode
          <input className="admin-input" value={passcode} onChange={(event) => setPasscode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit passcode" type="password" inputMode="numeric" maxLength={6} />
        </label>
        <button className="admin-primary" disabled={busy} onClick={() => void send()}>Sign treasury send</button>
      </section>
      <section className="admin-panel admin-send-panel">
        <div className="admin-panel-heading"><h2>Bulk airdrop</h2></div>
        <p>One CSV row per demo wallet. Amounts must be positive integer base units.</p>
        <label className="admin-label" htmlFor="airdrop-csv">CSV (address, asset, amountBase)
          <textarea id="airdrop-csv" className="admin-input admin-textarea" value={airdropCsv} onChange={(event) => setAirdropCsv(event.target.value)} placeholder={"address,asset,amountBase\n0x...,ETH,1000000000000000000"} />
        </label>
        <button className="admin-primary" disabled={busy} onClick={() => void submitAirdrop()}>Sign bulk airdrop</button>
      </section>
      <section className="admin-panel admin-send-panel">
        <div className="admin-panel-heading"><h2>Wallet access</h2></div>
        <label className="admin-label">Wallet address
          <input className="admin-input" value={freezeAddress} onChange={(event) => setFreezeAddress(event.target.value)} placeholder="Wallet address" />
        </label>
        <label className="admin-label">Action
          <select className="admin-input" value={freeze ? "freeze" : "unfreeze"} onChange={(event) => setFreeze(event.target.value === "freeze")}>
            <option value="freeze">Freeze</option><option value="unfreeze">Unfreeze</option>
          </select>
        </label>
        <button className="admin-secondary" disabled={busy} onClick={() => void updateFreezeState()}>Apply wallet status</button>
      </section>
      <section className="admin-panel">
        <div className="admin-panel-heading">
          <h2>Recent audit events</h2>
          <button className="admin-secondary" disabled={busy} onClick={() => void refreshAudit()}>Refresh</button>
        </div>
        {auditError ? <p role="status">{auditError}</p> : auditLogs.length === 0 ? <p>No audit events available.</p> : (
          <ul className="admin-audit-list">
            {auditLogs.map((entry) => (
              <li key={entry.id}>
                <b>{entry.action}</b>
                <small>{new Date(entry.createdAt).toLocaleString()}</small>
                <code>{JSON.stringify(entry.meta)}</code>
              </li>
            ))}
          </ul>
        )}
      </section>
      {message && <p className="admin-message" role="status">{message}</p>}
    </main>
  );
}
