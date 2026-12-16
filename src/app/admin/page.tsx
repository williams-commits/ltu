"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
type SupportMessage = {
  id: string;
  senderRole: "USER" | "ADMIN";
  body: string;
  createdAt: string;
};
type SupportConversation = {
  id: string;
  userWalletId: string;
  subject: string;
  status: "OPEN" | "CLOSED";
  updatedAt: string;
  user: { handle: string | null };
  messages: SupportMessage[];
  _count: { messages: number };
};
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
  const [supportThreads, setSupportThreads] = useState<SupportConversation[]>([]);
  const [selectedSupportId, setSelectedSupportId] = useState<string | null>(null);
  const [selectedSupport, setSelectedSupport] = useState<SupportConversation | null>(null);
  const [supportReply, setSupportReply] = useState("");
  const [supportChatError, setSupportChatError] = useState("");
  const [supportChatBusy, setSupportChatBusy] = useState(false);
  const [supportInboxLive, setSupportInboxLive] = useState(false);
  const [supportThreadLive, setSupportThreadLive] = useState(false);
  const supportMessagesEndRef = useRef<HTMLDivElement>(null);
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
    const [
      { response: overviewResponse, data: overviewData },
      { response: auditResponse, data: auditData },
      { response: supportResponse, data: supportData },
    ] =
      await Promise.all([
        fetch("/api/admin/overview").then(readApi),
        fetch("/api/admin/audit").then(readApi),
        fetch("/api/admin/support").then(readApi),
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
    if (supportResponse.ok && Array.isArray(supportData.conversations)) {
      const conversations = supportData.conversations as SupportConversation[];
      setSupportThreads(conversations);
      setSelectedSupportId((current) =>
        current && conversations.some((item) => item.id === current)
          ? current
          : conversations[0]?.id ?? null,
      );
      setSupportChatError("");
    } else {
      setSupportThreads([]);
      setSupportChatError(String(supportData.error ?? "Could not load support inbox."));
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!overview) return;
    const source = new EventSource("/api/admin/support/events");
    source.onopen = () => setSupportInboxLive(true);
    source.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as { conversations?: SupportConversation[] };
        if (Array.isArray(data.conversations)) setSupportThreads(data.conversations);
      } catch {
        setSupportChatError("Received an invalid live support inbox update.");
      }
    };
    source.onerror = () => setSupportInboxLive(false);
    return () => source.close();
  }, [overview]);

  useEffect(() => {
    if (!overview || !selectedSupportId) return;
    let active = true;
    let source: EventSource | null = null;
    void (async () => {
      try {
        const response = await fetch(`/api/support/conversations/${selectedSupportId}`, { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not open this conversation.");
        if (!active) return;
        setSelectedSupport(data.conversation as SupportConversation);
        source = new EventSource(`/api/support/conversations/${selectedSupportId}/events`);
        source.onopen = () => setSupportThreadLive(true);
        source.onmessage = (event) => {
          try {
            const update = JSON.parse(event.data) as { conversation?: SupportConversation };
            if (update.conversation) setSelectedSupport(update.conversation);
          } catch {
            setSupportChatError("Received an invalid live support message.");
          }
        };
        source.onerror = () => setSupportThreadLive(false);
      } catch (error) {
        if (active) setSupportChatError(error instanceof Error ? error.message : "Could not open this conversation.");
      }
    })();
    return () => {
      active = false;
      source?.close();
    };
  }, [overview, selectedSupportId]);

  useEffect(() => {
    supportMessagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [selectedSupport?.id, selectedSupport?.messages.length]);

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

  async function sendSupportReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = supportReply.trim();
    if (!selectedSupportId || !body || supportChatBusy) return;
    setSupportChatBusy(true);
    setSupportChatError("");
    try {
      const { response, data } = await fetch(`/api/support/conversations/${selectedSupportId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      }).then(readApi);
      if (!response.ok) throw new Error(String(data.error ?? "Could not send support reply."));
      const sent = data.message as SupportMessage;
      if (!sent?.id) throw new Error("Support returned an invalid message.");
      setSelectedSupport((current) => current && ({
        ...current,
        updatedAt: sent.createdAt,
        messages: current.messages.some((item) => item.id === sent.id)
          ? current.messages
          : [...current.messages, sent],
      }));
      setSupportReply("");
    } catch (error) {
      setSupportChatError(error instanceof Error ? error.message : "Could not send support reply.");
    } finally {
      setSupportChatBusy(false);
    }
  }

  async function toggleSupportStatus() {
    if (!selectedSupport || supportChatBusy) return;
    setSupportChatBusy(true);
    setSupportChatError("");
    try {
      const { response, data } = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId: selectedSupport.id,
          status: selectedSupport.status === "OPEN" ? "CLOSED" : "OPEN",
        }),
      }).then(readApi);
      if (!response.ok) throw new Error(String(data.error ?? "Could not update conversation status."));
      const conversation = data.conversation as SupportConversation;
      setSelectedSupport((current) => current ? { ...current, ...conversation } : current);
      await refreshAudit();
    } catch (error) {
      setSupportChatError(error instanceof Error ? error.message : "Could not update conversation status.");
    } finally {
      setSupportChatBusy(false);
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
      <section className="admin-panel admin-support-panel">
        <div className="admin-panel-heading">
        <h2>Live support</h2>
        <span className={`admin-live-indicator ${supportInboxLive ? "is-live" : ""}`}>
          <i />{supportInboxLive ? "Inbox live" : "Connecting"}
        </span>
        </div>
        {supportChatError && <p className="admin-message" role="status">{supportChatError}</p>}
        <div className="admin-support-layout">
        <nav className="admin-support-threads" aria-label="Support conversations">
          {supportThreads.length === 0
            ? <p>{overview ? "No support conversations yet." : "Admin access required."}</p>
            : supportThreads.map((thread) => (
              <button
                className={`admin-support-thread ${selectedSupportId === thread.id ? "is-selected" : ""}`}
                key={thread.id}
                onClick={() => {
                  setSelectedSupportId(thread.id);
                  setSelectedSupport(thread);
                  setSupportReply("");
                  setSupportChatError("");
                  setSupportThreadLive(false);
                }}
              >
                <span><b>{thread.subject}</b><small>{thread.user.handle ?? thread.userWalletId.slice(0, 12)}</small></span>
                <small className={`support-status support-status-${thread.status.toLowerCase()}`}>{thread.status}</small>
                <small className="admin-support-preview">{thread.messages[0]?.body ?? "No messages"}</small>
              </button>
            ))}
        </nav>
        {selectedSupport ? (
          <div className="admin-support-chat">
            <header className="admin-support-chat-header">
              <div>
                <b>{selectedSupport.subject}</b>
                <small>{selectedSupport.user.handle ?? selectedSupport.userWalletId} · {supportThreadLive ? "Live messages" : "Connecting…"}</small>
              </div>
              <button className="admin-secondary" disabled={supportChatBusy} onClick={() => void toggleSupportStatus()}>
                {selectedSupport.status === "OPEN" ? "Close" : "Reopen"}
              </button>
            </header>
            <div className="admin-support-messages" aria-live="polite">
              {selectedSupport.messages.map((item) => (
                <article className={`admin-support-message ${item.senderRole === "ADMIN" ? "is-admin" : ""}`} key={item.id}>
                  <small>{item.senderRole === "ADMIN" ? "Support" : selectedSupport.user.handle ?? "User"} · {new Date(item.createdAt).toLocaleString()}</small>
                  <p>{item.body}</p>
                </article>
              ))}
              <div ref={supportMessagesEndRef} />
            </div>
            <form className="admin-support-composer" onSubmit={(event) => void sendSupportReply(event)}>
              <input
                value={supportReply}
                onChange={(event) => setSupportReply(event.target.value)}
                placeholder={selectedSupport.status === "CLOSED" ? "Reopen to reply" : "Reply to this conversation…"}
                maxLength={2000}
                disabled={supportChatBusy || selectedSupport.status === "CLOSED"}
              />
              <button className="admin-primary" type="submit" disabled={supportChatBusy || selectedSupport.status === "CLOSED" || !supportReply.trim()}>
                Send reply
              </button>
            </form>
          </div>
        ) : (
          <p className="admin-support-empty">{overview ? "Select a conversation to view and reply." : "Support inbox is admin-only."}</p>
        )}
        </div>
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
