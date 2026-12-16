"use client";

import { useEffect, useState } from "react";
import { Wallet as EthersWallet } from "ethers";
import * as ecc from "tiny-secp256k1";
import nacl from "tweetnacl";
import { QRCodeSVG } from "qrcode.react";
import { createMnemonic, deriveWallet, validateMnemonic, DerivedWallet } from "@/lib/crypto/derivation";
import { decryptKeystore, encryptKeystore, loadLocalKeystore, saveLocalKeystore } from "@/lib/client/keystore";
import { ASSET_DECIMALS, FEES, NETWORK } from "@/lib/constants";
import { canonicalPayload, SignedPayload } from "@/lib/ledger";

type Balances = Record<"ETH" | "BTC" | "SOL" | "CRO" | "USDC", string>;
function hexToBytes(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/.{1,2}/g)?.map((pair) => parseInt(pair, 16)) ?? []);
}
function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default function HomePage() {
  const [authenticated, setAuthenticated] = useState(false);
  const [role, setRole] = useState("USER");
  const [onboarding, setOnboarding] = useState<"none" | "create" | "restore" | "unlock">("none");
  const [step, setStep] = useState(1);
  const [mnemonic, setMnemonic] = useState("");
  const [derived, setDerived] = useState<DerivedWallet | null>(null);
  const [quizWords, setQuizWords] = useState<string[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<string[]>(["", "", ""]);
  const [passcode, setPasscode] = useState("");
  const [unlockPasscode, setUnlockPasscode] = useState("");
  const [balances, setBalances] = useState<Balances>({ ETH: "0", BTC: "0", SOL: "0", CRO: "0", USDC: "0" });
  const [wallets, setWallets] = useState<Array<{ chain: string; address: string }>>([]);
  const [transactions, setTransactions] = useState<Array<{ simHash: string; type: string; asset: string; amountBase: string; status: string }>>([]);
  const [tab, setTab] = useState<"home" | "send" | "receive" | "fund" | "wallet">("home");
  const [asset, setAsset] = useState<keyof Balances>("ETH");
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [sendPasscode, setSendPasscode] = useState("");
  const [profilePasscode, setProfilePasscode] = useState("");
  const [message, setMessage] = useState("");
  const [revealedMnemonic, setRevealedMnemonic] = useState("");

  async function refresh() {
    const result = await fetch("/api/wallet/balances");
    if (result.ok) {
      const data = await result.json();
      setBalances(data.balances);
      setWallets(data.wallets);
      setTransactions(data.transactions);
    }
  }

  useEffect(() => {
    void fetch("/api/session/me").then(async (response) => {
      if (!response.ok) {
        setAuthenticated(false);
        const keystore = await loadLocalKeystore();
        setOnboarding(keystore ? "unlock" : "none");
      } else {
        const data = await response.json();
        setAuthenticated(true);
        setRole(data.user.role);
        void refresh();
      }
    });
  }, []);

  async function authenticate(wallet: DerivedWallet) {
    const challenge = await fetch("/api/auth/challenge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: wallet.eth.address }),
    }).then((response) => response.json());
    if (!challenge.message) throw new Error(challenge.error ?? "Challenge failed");
    const signature = await new EthersWallet(wallet.eth.privateKey).signMessage(challenge.message);
    const response = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: challenge.message,
        signature,
        wallets: {
          ETH: wallet.eth.address,
          CRO: wallet.cro.address,
          BTC: wallet.btc.address,
          SOL: wallet.sol.address,
          publicKeys: {
            ETH: wallet.eth.publicKey,
            CRO: wallet.cro.publicKey,
            BTC: wallet.btc.publicKey,
            SOL: wallet.sol.publicKey,
          },
        },
      }),
    });
    if (!response.ok) throw new Error((await response.json()).error);
    setAuthenticated(true);
    setRole("USER");
    setOnboarding("none");
    await refresh();
  }

  async function startCreate() {
    const phrase = createMnemonic();
    const wallet = await deriveWallet(phrase);
    const words = phrase.split(" ");
    const indexes = [Math.floor(Math.random() * words.length), Math.floor(Math.random() * words.length), Math.floor(Math.random() * words.length)];
    setMnemonic(phrase);
    setDerived(wallet);
    setQuizWords(indexes.map((index) => `${index + 1}:${words[index]}`));
    setQuizAnswers(["", "", ""]);
    setStep(1);
    setOnboarding("create");
  }

  async function finishCreate() {
    if (!passcode || passcode.length < 6) {
      setMessage("Set a 6-digit passcode");
      return;
    }
    if (!derived) return;
    const keystore = await encryptKeystore(passcode, { mnemonic: derived.mnemonic, derived });
    await saveLocalKeystore(keystore);
    await authenticate(derived);
  }

  async function restore() {
    if (!validateMnemonic(mnemonic)) {
      setMessage("Enter a valid 12 or 24 word mnemonic");
      return;
    }
    if (!passcode || passcode.length < 6) {
      setMessage("Set a 6-digit passcode");
      return;
    }
    const wallet = await deriveWallet(mnemonic);
    setDerived(wallet);
    const keystore = await encryptKeystore(passcode, { mnemonic: wallet.mnemonic, derived: wallet });
    await saveLocalKeystore(keystore);
    await authenticate(wallet);
  }

  async function unlock() {
    const keystore = await loadLocalKeystore();
    if (!keystore) return;
    try {
      const plaintext = await decryptKeystore(unlockPasscode, keystore) as { derived: DerivedWallet };
      await authenticate(plaintext.derived);
    } catch {
      setMessage("Wrong passcode");
    }
  }

  function toBaseUnits(value: string, asset: keyof Balances): string {
    const [whole, fraction = ""] = value.split(".");
    if (!/^\d*$/.test(whole) || !/^\d*$/.test(fraction)) throw new Error("Invalid amount");
    const decimals = ASSET_DECIMALS[asset];
    if (fraction.length > decimals) throw new Error("Too many decimal places");
    return (BigInt(whole || "0") * BigInt(10) ** BigInt(decimals) + BigInt((fraction + "0".repeat(decimals)).slice(0, decimals))).toString();
  }

  async function submitSend() {
    if (!sendPasscode || sendPasscode.length < 6) {
      setMessage("Re-enter your 6-digit passcode");
      return;
    }
    const keystore = await loadLocalKeystore();
    if (!keystore) {
      setMessage("Local keystore missing");
      return;
    }
    try {
      await decryptKeystore(sendPasscode, keystore);
    } catch {
      setMessage("Wrong passcode");
      return;
    }
    if (!derived) {
      setMessage("Unlock your wallet before sending");
      return;
    }
    const recipientWallet = wallets.find((wallet) => wallet.address.toLowerCase() === recipient.toLowerCase());
    if (!recipientWallet) {
      setMessage("Address not on demo network — external sends disabled in simulation.");
      return;
    }
    const walletForAsset = derived[asset === "USDC" ? "eth" : asset.toLowerCase() as "eth" | "btc" | "sol" | "cro"];
    const chain = asset === "USDC" ? "ETH" : asset;
    const quote = await fetch("/api/transfers/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: walletForAsset.address, to: recipient, asset }),
    }).then((response) => response.json());
    const amountBase = toBaseUnits(amount, asset);
    const payload: SignedPayload = {
      network: NETWORK,
      chain,
      from: walletForAsset.address,
      to: recipient,
      asset,
      amountBase,
      feeBase: FEES[asset],
      nonce: quote.nonce,
      ts: new Date().toISOString(),
    };
    const text = canonicalPayload(payload);
    let signature = "";
    if (chain === "ETH" || chain === "CRO") {
      signature = await new EthersWallet(walletForAsset.privateKey).signMessage(text);
    } else if (chain === "BTC") {
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
      signature = bytesToHex(ecc.sign(hash, hexToBytes(walletForAsset.privateKey)));
    } else {
      const secret = nacl.sign.keyPair.fromSeed(hexToBytes(walletForAsset.privateKey));
      signature = bytesToHex(nacl.sign.detached(new TextEncoder().encode(text), secret.secretKey));
    }
    const response = await fetch("/api/transfers/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payload, signature, idempotencyKey: `send:${derived.walletId}:${asset}:${payload.nonce}` }),
    });
    const data = await response.json();
    setMessage(response.ok ? `Submitted ${data.simHash}` : data.error);
    if (response.ok) await refresh();
  }

  async function faucet() {
    const response = await fetch("/api/faucet/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ asset }),
    });
    const data = await response.json();
    setMessage(response.ok ? `Faucet credited ${data.simHash}` : data.error);
    if (response.ok) await refresh();
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthenticated(false);
    setOnboarding("none");
  }

  async function revealMnemonic() {
    const keystore = await loadLocalKeystore();
    if (!keystore) return;
    try {
      const plaintext = await decryptKeystore(profilePasscode, keystore) as { mnemonic: string };
      setRevealedMnemonic(plaintext.mnemonic);
    } catch {
      setMessage("Wrong passcode");
    }
  }

  async function exportKeystore() {
    const keystore = await loadLocalKeystore();
    if (!keystore) return;
    const blob = new Blob([JSON.stringify(keystore, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ult-wallet-keystore.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const primaryEth = derived?.eth.address ?? wallets.find((wallet) => wallet.chain === "ETH")?.address ?? "";
  const receiveAddress = wallets.find((wallet) => wallet.chain === (asset === "USDC" ? "ETH" : asset))?.address ?? primaryEth;

  if (!authenticated) {
    return (
      <main style={{ minHeight:"100vh", display:"grid", placeItems:"center", padding:24 }}>
        <div className="card" style={{ width:"min(520px,100%)", padding:32 }}>
          <span className="pill">SIMULATION · NO REAL FUNDS</span>
          <h1 style={{ fontSize:36, margin:"18px 0 8px" }}>Your keys. Your funds.</h1>
          {onboarding === "unlock" ? (
            <>
              <p>Unlock this device with your passcode.</p>
              <input className="input" type="password" inputMode="numeric" maxLength={6} value={unlockPasscode} onChange={(event) => setUnlockPasscode(event.target.value)} placeholder="6-digit passcode" />
              <button className="btn" style={{ width:"100%", marginTop:12 }} onClick={unlock}>Unlock wallet</button>
              <button className="btn-secondary" style={{ width:"100%", marginTop:8 }} onClick={() => setOnboarding("restore")}>Restore instead</button>
            </>
          ) : onboarding === "create" ? (
            <>
              <div style={{ height:8, background:"#1A1E27", borderRadius:99, overflow:"hidden" }}><div style={{ width:`${step / 3 * 100}%`, height:"100%", background:"#2E6BFF" }} /></div>
              {step === 1 && (
                <>
                  <h3 style={{ marginTop:24 }}>Backup your 12 words</h3>
                  <div style={{ filter:"blur(8px)", userSelect:"none", border:"1px solid rgba(255,255,255,.08)", borderRadius:12, padding:16, lineHeight:"32px" }}>
                    {mnemonic}
                  </div>
                  <p style={{ fontSize:12, color:"#AEB5C2" }}>Screenshot warning · copying is disabled</p>
                  <button className="btn" style={{ width:"100%" }} onClick={() => setStep(2)}>Reveal backup complete</button>
                </>
              )}
              {step === 2 && (
                <>
                  <h3>Verify 3 backup words</h3>
                  {quizWords.map((entry, index) => (
                    <div key={entry} style={{ marginTop:10 }}>
                      <label>Word {entry.split(":")[0]}</label>
                      <input className="input" value={quizAnswers[index]} onChange={(event) => setQuizAnswers((old) => old.map((value, i) => i === index ? event.target.value : value))} />
                    </div>
                  ))}
                  <button className="btn" style={{ width:"100%", marginTop:12 }} onClick={() => {
                    if (quizWords.every((entry, index) => entry.split(":")[1] === quizAnswers[index].trim())) setStep(3);
                    else setMessage("One or more backup words are incorrect");
                  }}>Verify</button>
                </>
              )}
              {step === 3 && (
                <>
                  <h3>Passcode</h3>
                  <input className="input" type="password" inputMode="numeric" maxLength={6} value={passcode} onChange={(event) => setPasscode(event.target.value)} placeholder="6-digit passcode" />
                  <button className="btn" style={{ width:"100%", marginTop:12 }} onClick={finishCreate}>Secure wallet</button>
                </>
              )}
            </>
          ) : onboarding === "restore" ? (
            <>
              <h3>Restore your wallet</h3>
              <textarea className="input" rows={4} value={mnemonic} onChange={(event) => setMnemonic(event.target.value)} placeholder="12 or 24 word mnemonic" />
              <input className="input" style={{ marginTop:10 }} type="password" inputMode="numeric" maxLength={6} value={passcode} onChange={(event) => setPasscode(event.target.value)} placeholder="New 6-digit passcode" />
              <button className="btn" style={{ width:"100%", marginTop:12 }} onClick={restore}>Restore and sign in</button>
              <button className="btn-secondary" style={{ width:"100%", marginTop:8 }} onClick={() => setOnboarding("none")}>Back</button>
            </>
          ) : (
            <>
              <p style={{ color:"#AEB5C2" }}>One wallet identity. No email or password.</p>
              <button className="btn" style={{ width:"100%" }} onClick={startCreate}>Create wallet</button>
              <button className="btn-secondary" style={{ width:"100%", marginTop:10 }} onClick={() => setOnboarding("restore")}>Restore wallet</button>
            </>
          )}
          {message && <p style={{ color:"#EA3943", fontSize:13 }}>{message}</p>}
        </div>
      </main>
    );
  }

  return (
    <>
      <aside style={{ position:"fixed", inset:"0 auto 0 0", width:210, borderRight:"1px solid rgba(255,255,255,.07)", padding:20 }} className="card">
        <strong style={{ color:"#86A9FF" }}>ULT / Wallet</strong>
        <nav style={{ display:"grid", gap:8, marginTop:32 }}>
          {["home","wallet","markets","feed","terminal","admin"].map((item) => (
            item === "markets" || item === "feed" || item === "terminal" || item === "admin"
              ? <a key={item} href={`/${item === "terminal" ? "terminal" : item}`} style={{ color:"#C5CBD7", textDecoration:"none", padding:"10px 12px" }}>{item[0].toUpperCase()+item.slice(1)}</a>
              : <button key={item} className="btn-secondary" onClick={() => setTab(item as "home" | "wallet")} style={{ textAlign:"left" }}>{item[0].toUpperCase()+item.slice(1)}</button>
          ))}
        </nav>
        <button className="btn-secondary" style={{ position:"absolute", bottom:20, width:170 }} onClick={logout}>Lock / logout</button>
      </aside>
      <main style={{ marginLeft:210, minHeight:"100vh", padding:"28px clamp(20px,5vw,64px) 90px" }}>
        <header style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
          <div><span className="pill">Ult Demo Network · off-chain ledger</span></div>
          {role === "ADMIN" && <a className="pill" href="/admin" style={{ textDecoration:"none" }}>ADMIN</a>}
        </header>
        {tab === "home" && (
          <>
            <h1 style={{ fontSize:42, margin:"32px 0 4px" }}>One balance</h1>
            <p style={{ color:"#AEB5C2" }}>Live demo wallet · no gas switching</p>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:12, margin:"24px 0" }}>
              <button className="btn" onClick={() => setTab("send")}>Send</button>
              <button className="btn-secondary" onClick={() => setTab("receive")}>Receive</button>
              <button className="btn-secondary" onClick={() => setTab("fund")}>Fund</button>
            </div>
            <div style={{ display:"grid", gap:10 }}>
              {(["ETH","BTC","SOL","CRO","USDC"] as const).map((name) => (
                <div className="card" key={name} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:18 }}>
                  <div><strong>{name}</strong><div style={{ color:"#16C784", fontSize:12 }}>Live · demo</div></div>
                  <strong>{balances[name]}</strong>
                </div>
              ))}
            </div>
          </>
        )}
        {tab === "send" && (
          <section className="card" style={{ maxWidth:560, padding:24 }}>
            <h2>Send</h2>
            <select className="input" value={asset} onChange={(event) => setAsset(event.target.value as keyof Balances)}>{Object.keys(balances).map((name) => <option key={name}>{name}</option>)}</select>
            <input className="input" style={{ marginTop:10 }} value={recipient} onChange={(event) => setRecipient(event.target.value)} placeholder="Demo recipient address" />
            <input className="input" style={{ marginTop:10 }} value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Amount" inputMode="decimal" />
            <input className="input" style={{ marginTop:10 }} type="password" inputMode="numeric" maxLength={6} value={sendPasscode} onChange={(event) => setSendPasscode(event.target.value)} placeholder="Re-enter 6-digit passcode" />
            <div style={{ display:"flex", justifyContent:"space-between", color:"#AEB5C2", margin:"12px 2px" }}>
              <span>Fee</span><strong>{FEES[asset]} base units</strong>
            </div>
            <button className="btn" style={{ width:"100%" }} onClick={submitSend}>Review & sign</button>
          </section>
        )}
        {tab === "receive" && (
          <section className="card" style={{ maxWidth:560, padding:24 }}>
            <h2>Receive {asset}</h2>
            <select className="input" value={asset} onChange={(event) => setAsset(event.target.value as keyof Balances)}>{Object.keys(balances).map((name) => <option key={name}>{name}</option>)}</select>
            <div style={{ display:"grid", placeItems:"center", margin:24 }}><QRCodeSVG value={receiveAddress || "ULT-WALLET-DEMO"} size={180} fgColor="#F7F8FA" bgColor="#12151C" /></div>
            <code style={{ display:"block", wordBreak:"break-all", color:"#AEB5C2" }}>{receiveAddress}</code>
            <button className="btn-secondary" style={{ width:"100%", marginTop:16 }} onClick={() => navigator.clipboard.writeText(receiveAddress)}>Copy address</button>
          </section>
        )}
        {tab === "fund" && (
          <section className="card" style={{ maxWidth:560, padding:24 }}>
            <h2>Top up once</h2>
            <select className="input" value={asset} onChange={(event) => setAsset(event.target.value as keyof Balances)}>{Object.keys(balances).map((name) => <option key={name}>{name}</option>)}</select>
            <button className="btn" style={{ width:"100%", marginTop:12 }} onClick={faucet}>Claim demo funds</button>
          </section>
        )}
        {tab === "wallet" && (
          <section style={{ display:"grid", gap:10 }}>
            <div className="card" style={{ padding:20 }}><h2>Wallet activity</h2>{transactions.map((tx) => <a key={tx.simHash} href={`/terminal/tx/${tx.simHash}`} style={{ display:"flex", justifyContent:"space-between", color:"white", textDecoration:"none", borderTop:"1px solid rgba(255,255,255,.06)", padding:"12px 0" }}><span>{tx.type} · {tx.asset}</span><span>{tx.status}</span></a>)}</div>
            <div className="card" style={{ padding:20 }}>
              <h2>Profile & security</h2>
              <input className="input" type="password" inputMode="numeric" maxLength={6} value={profilePasscode} onChange={(event) => setProfilePasscode(event.target.value)} placeholder="Re-enter 6-digit passcode" />
              <div style={{ display:"flex", gap:8, marginTop:10 }}>
                <button className="btn-secondary" onClick={revealMnemonic}>Reveal mnemonic</button>
                <button className="btn-secondary" onClick={exportKeystore}>Export keystore</button>
              </div>
              {revealedMnemonic && <code style={{ display:"block", marginTop:12, wordBreak:"break-word" }}>{revealedMnemonic}</code>}
            </div>
          </section>
        )}
        {message && <p className="pill" style={{ marginTop:16, display:"inline-block" }}>{message}</p>}
      </main>
      <div className="simulation">SIMULATION · NO REAL FUNDS</div>
    </>
  );
}
