"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  ArrowUpRight,
  ArrowLeft,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleDollarSign,
  LayoutDashboard,
  Landmark,
  MessageSquareText,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  WalletCards,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { decryptKeystore, loadLocalKeystore } from "@/lib/client/keystore";
import { ASSET_DECIMALS, SUPPORTED_CHAINS, type Asset, type Chain } from "@/lib/constants";
import { humanAmountToBase } from "@/lib/amount";
import { getAssetDisplayName, getAssetDisplaySymbol, SUPPORTED_ASSETS } from "@/lib/asset-metadata";
import { appPath } from "@/lib/app-path";

const ADMIN_TAB_VALUES = ["overview", "support", "treasury", "wallets", "access"] as const;
type AdminTab = (typeof ADMIN_TAB_VALUES)[number];
type SupportedAsset = Asset;
type FaucetConfigDraft = { asset: SupportedAsset; dripAmount: string; cooldownSec: string; reserveBase: string };
const WALLETS_PER_PAGE = 10;

function isAdminTab(value: string | null): value is AdminTab {
  return ADMIN_TAB_VALUES.some((tab) => tab === value);
}

function isSupportedAsset(value: string): value is SupportedAsset {
  return (SUPPORTED_ASSETS as readonly string[]).includes(value);
}

type AdminOverview = {
  users: number;
  wallets: number;
  transactions: number;
  treasury: Record<"ADMIN_TREASURY" | "FAUCET_TREASURY" | "FEE_COLLECTOR", Record<string, string>>;
  treasuryAddresses: Record<Chain, string>;
};
type ReconcileResult = { asset: string; ok: boolean };
type AdminWalletRow = {
  walletId: string;
  handle: string | null;
  createdAt: string;
  frozen: boolean;
  hasRecoveryBackup: boolean;
  addresses: Record<string, string>;
  balances: Record<string, string>;
};
type AuditEntry = {
  id: string;
  actorWalletId: string;
  action: string;
  meta: unknown;
  createdAt: string;
};
type AirdropRow = { address: string; asset: string; amount: string };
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
  const header = rows[0]?.toLowerCase().replace(/\s/g, "");
  if (header === "address,asset,amountbase") {
    throw new Error("Use human-readable amounts in the CSV `amount` column, not base units.");
  }
  if (header === "address,asset,amount") rows.shift();
  if (rows.length === 0) throw new Error("Add at least one recipient row.");
  return rows.map((row, index) => {
    const [address, asset, amount, ...extra] = row.split(",").map((field) => field.trim());
    if (extra.length > 0 || !address || !asset || !amount) {
      throw new Error(`CSV row ${index + 1} must contain address, asset, and amount.`);
    }
    if (!isSupportedAsset(asset)) {
      throw new Error(`CSV row ${index + 1} has an unsupported asset.`);
    }
    if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(amount) || !/[1-9]/.test(amount)) {
      throw new Error(`CSV row ${index + 1} must use a positive human-readable amount.`);
    }
    return { address, asset, amount };
  });
}

// function formatBaseUnits(value: string): string {
//   return /^-?\d+$/.test(value) ? BigInt(value).toLocaleString("en-US") : value;
// }

function formatAssetBalance(value: string, asset: string): string {
  if (!/^-?\d+$/.test(value) || !(asset in ASSET_DECIMALS)) return value;
  const amount = BigInt(value);
  const decimals = ASSET_DECIMALS[asset as keyof typeof ASSET_DECIMALS];
  const scale = 10n ** BigInt(decimals);
  const absolute = amount < 0n ? -amount : amount;
  const whole = (absolute / scale).toLocaleString("en-US");
  const fraction = (absolute % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${amount < 0n ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

function formatWalletLabel(walletId: string): string {
  return walletId.length > 20 ? `${walletId.slice(0, 10)}…${walletId.slice(-8)}` : walletId;
}

export default function AdminConsolePage({ initialRole }: { initialRole: "ADMIN" | "SUPPORT" }) {
  return (
    <Suspense fallback={<main className="admin-console"><p className="admin-loading">Loading admin workspace…</p></main>}>
      <AdminConsole initialRole={initialRole} />
    </Suspense>
  );
}

function AdminConsole({ initialRole }: { initialRole: "ADMIN" | "SUPPORT" }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [adminWallets, setAdminWallets] = useState<AdminWalletRow[]>([]);
  const [walletSearch, setWalletSearch] = useState("");
  const [walletPage, setWalletPage] = useState(1);
  const [expandedWalletId, setExpandedWalletId] = useState<string | null>(null);
  const [transferLocked, setTransferLocked] = useState(false);
  const [walletCreationMethod, setWalletCreationMethod] = useState<"mnemonic" | "passcode">("mnemonic");
  const [accessRole, setAccessRole] = useState<"ADMIN" | "SUPPORT" | "USER" | null>(initialRole);
  const isSupportAgent = accessRole === "SUPPORT";
  const hasSupportAccess = accessRole === "ADMIN" || isSupportAgent;
  const activeTab = isSupportAgent ? "support" : isAdminTab(requestedTab) ? requestedTab : "overview";
  const [recoveryWalletId, setRecoveryWalletId] = useState<string | null>(null);
  const [adminRecoveryPassphrase, setAdminRecoveryPassphrase] = useState("");
  const [recoveryPassphraseConfigured, setRecoveryPassphraseConfigured] = useState<boolean | null>(null);
  const [recoveryPassphrasePending, setRecoveryPassphrasePending] = useState(false);
  const [recoveryEncryptionConfigured, setRecoveryEncryptionConfigured] = useState<boolean | null>(null);
  const [generatedRecoveryPassphrase, setGeneratedRecoveryPassphrase] = useState("");
  const [recoveryPassphraseConfirmation, setRecoveryPassphraseConfirmation] = useState("");
  const [revealedWalletMnemonic, setRevealedWalletMnemonic] = useState("");
  const [fundingAsset, setFundingAsset] = useState<SupportedAsset>("ETH");
  const [fundingAmount, setFundingAmount] = useState("");
  const [faucetConfigs, setFaucetConfigs] = useState<FaucetConfigDraft[]>([]);
  const [faucetConfigError, setFaucetConfigError] = useState("");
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
  const [supportThreadRetry, setSupportThreadRetry] = useState(0);
  const supportThreadLoading = Boolean(
    hasSupportAccess && selectedSupportId && selectedSupport?.id !== selectedSupportId && !supportChatError,
  );
  const supportMessagesRef = useRef<HTMLDivElement>(null);
  const [asset, setAsset] = useState("ETH");
  const [address, setAddress] = useState("");
  const [amount, setAmount] = useState("");
  const [airdropCsv, setAirdropCsv] = useState("");
  const [freezeAddress, setFreezeAddress] = useState("");
  const [freeze, setFreeze] = useState(true);
  const [message, setMessage] = useState("");
  const [passcode, setPasscode] = useState("");
  const [busy, setBusy] = useState(false);
  const filteredAdminWallets = useMemo(() => {
    const query = walletSearch.trim().toLowerCase();
    if (!query) return adminWallets;
    return adminWallets.filter((wallet) =>
      [
        wallet.handle ?? "",
        wallet.walletId,
        wallet.frozen ? "frozen" : "active",
        ...Object.values(wallet.addresses),
      ].some((value) => value.toLowerCase().includes(query)),
    );
  }, [adminWallets, walletSearch]);
  const walletPageCount = Math.max(1, Math.ceil(filteredAdminWallets.length / WALLETS_PER_PAGE));
  const currentWalletPage = Math.min(walletPage, walletPageCount);
  const pageWallets = filteredAdminWallets.slice(
    (currentWalletPage - 1) * WALLETS_PER_PAGE,
    currentWalletPage * WALLETS_PER_PAGE,
  );
  const firstWalletIndex = filteredAdminWallets.length === 0 ? 0 : (currentWalletPage - 1) * WALLETS_PER_PAGE + 1;
  const lastWalletIndex = Math.min(currentWalletPage * WALLETS_PER_PAGE, filteredAdminWallets.length);

  function clearWalletDetails() {
    setExpandedWalletId(null);
    setRecoveryWalletId(null);
    setAdminRecoveryPassphrase("");
    setRevealedWalletMnemonic("");
  }

  function toggleWalletDetails(walletId: string) {
    setExpandedWalletId((current) => current === walletId ? null : walletId);
    setRecoveryWalletId(null);
    setAdminRecoveryPassphrase("");
    setRevealedWalletMnemonic("");
  }

  function changeAdminTab(value: string) {
    if (!isAdminTab(value)) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", value);
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
  }

  const refresh = useCallback(async () => {
    const { response: sessionResponse, data: sessionData } =
      await fetch(appPath("/api/session/me")).then(readApi);
    const role = sessionResponse.ok && sessionData.user && typeof sessionData.user === "object"
      ? (sessionData.user as { role?: string }).role
      : null;
    const validRole = role === "ADMIN" || role === "SUPPORT" || role === "USER" ? role : null;
    setAccessRole(validRole);
    if (validRole !== "ADMIN" && validRole !== "SUPPORT") {
      router.refresh();
      return;
    }

    const { response: supportResponse, data: supportData } =
      await fetch(appPath("/api/admin/support")).then(readApi);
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

    if (validRole === "SUPPORT") return;

    const [
      { response: overviewResponse, data: overviewData },
      { response: auditResponse, data: auditData },
      { response: walletsResponse, data: walletsData },
      { response: recoveryPassphraseResponse, data: recoveryPassphraseData },
      { response: settingsResponse, data: settingsData },
      { response: faucetResponse, data: faucetData },
    ] = await Promise.all([
      fetch(appPath("/api/admin/overview")).then(readApi),
      fetch(appPath("/api/admin/audit")).then(readApi),
      fetch(appPath("/api/admin/wallets")).then(readApi),
      fetch(appPath("/api/admin/recovery-passphrase")).then(readApi),
      fetch(appPath("/api/admin/settings")).then(readApi),
      fetch(appPath("/api/faucet/config")).then(readApi),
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
    if (walletsResponse.ok && Array.isArray(walletsData.wallets)) {
      setAdminWallets(walletsData.wallets as AdminWalletRow[]);
    } else {
      setAdminWallets([]);
    }
    if (recoveryPassphraseResponse.ok) {
      setRecoveryPassphraseConfigured(Boolean(recoveryPassphraseData.configured));
      setRecoveryPassphrasePending(Boolean(recoveryPassphraseData.pending));
      setRecoveryEncryptionConfigured(Boolean(recoveryPassphraseData.encryptionKeyConfigured));
    } else {
      setRecoveryPassphraseConfigured(null);
      setRecoveryPassphrasePending(false);
      setRecoveryEncryptionConfigured(null);
    }
    if (settingsResponse.ok) {
      setTransferLocked(Boolean(settingsData.transferLocked));
      setWalletCreationMethod(settingsData.walletCreationMethod === "passcode" ? "passcode" : "mnemonic");
    }
    if (faucetResponse.ok && Array.isArray(faucetData.config)) {
      const savedConfigs = faucetData.config as Array<{
        asset?: unknown;
        dripBase?: unknown;
        cooldownSec?: unknown;
        reserveBase?: unknown;
      }>;
      setFaucetConfigs(SUPPORTED_ASSETS.map((asset) => {
        const config = savedConfigs.find((item) => item.asset === asset);
        const dripBase = typeof config?.dripBase === "string" ? config.dripBase : "0";
        const cooldownSec = typeof config?.cooldownSec === "number" ? config.cooldownSec : 86_400;
        const reserveBase = typeof config?.reserveBase === "string" ? config.reserveBase : "0";
        return {
          asset,
          dripAmount: formatAssetBalance(dripBase, asset),
          cooldownSec: String(cooldownSec),
          reserveBase,
        };
      }));
      setFaucetConfigError("");
    } else {
      setFaucetConfigs([]);
      setFaucetConfigError(String(faucetData.error ?? "Could not load faucet settings."));
    }
  }, [
    router,
    setOverview,
    setAdminWallets,
    setRecoveryPassphraseConfigured,
    setRecoveryPassphrasePending,
    setRecoveryEncryptionConfigured,
    setTransferLocked,
    setWalletCreationMethod,
    setAccessRole,
    setAuditLogs,
    setAuditError,
    setSupportThreads,
    setSelectedSupportId,
    setSupportChatError,
    setFaucetConfigs,
    setFaucetConfigError,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!revealedWalletMnemonic) return;
    const timer = window.setTimeout(() => {
      setRecoveryWalletId(null);
      setRevealedWalletMnemonic("");
    }, 30_000);
    return () => window.clearTimeout(timer);
  }, [revealedWalletMnemonic]);

  useEffect(() => {
    if (isSupportAgent && requestedTab !== "support") {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", "support");
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    }
  }, [isSupportAgent, pathname, requestedTab, router, searchParams]);

  useEffect(() => {
    if (!hasSupportAccess) return;
    const source = new EventSource(appPath("/api/admin/support/events"));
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
  }, [hasSupportAccess]);

  useEffect(() => {
    if (!hasSupportAccess || !selectedSupportId) return;
    let active = true;
    let source: EventSource | null = null;
    void (async () => {
      try {
        const response = await fetch(appPath(`/api/support/conversations/${selectedSupportId}`), { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not open this conversation.");
        if (!active) return;
        setSupportThreadLive(false);
        setSelectedSupport(data.conversation as SupportConversation);
        source = new EventSource(appPath(`/api/support/conversations/${selectedSupportId}/events`));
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
  }, [hasSupportAccess, selectedSupportId, supportThreadRetry]);

  useEffect(() => {
    const messages = supportMessagesRef.current;
    if (messages) messages.scrollTo({ top: messages.scrollHeight, behavior: "smooth" });
  }, [selectedSupport?.id, selectedSupport?.messages.length]);

  async function authorizeLocalAction(): Promise<boolean> {
    if (!/^\d{6}$/.test(passcode)) {
      setMessage("Enter the 6-digit local wallet passcode.");
      return false;
    }
    const keystore = await loadLocalKeystore();
    if (!keystore) {
      setMessage("The administrator keystore is not available on this device.");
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
      const { response, data } = await fetch(appPath("/api/admin/send"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: address, asset, amount }),
      }).then(readApi);
      if (response.ok && typeof data.simHash !== "string") {
        setMessage("Asset send returned an invalid response.");
        return;
      }
      setMessage(response.ok ? `Submitted ${data.simHash}` : String(data.error ?? "Asset send failed."));
      if (response.ok) {
        setAmount("");
        await refresh();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Asset send failed.");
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
      const { response, data } = await fetch(appPath("/api/admin/airdrop"), {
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
      const { response, data } = await fetch(appPath("/api/admin/freeze"), {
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

  async function updatePlatformSettings(nextLocked: boolean, nextMethod: "mnemonic" | "passcode") {
    setBusy(true);
    setMessage("");
    try {
      const { response, data } = await fetch(appPath("/api/admin/settings"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transferLocked: nextLocked, walletCreationMethod: nextMethod }),
      }).then(readApi);
      if (!response.ok) throw new Error(String(data.error ?? "Settings update failed."));
      setTransferLocked(nextLocked);
      setWalletCreationMethod(nextMethod);
      setMessage("Platform settings updated.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Settings update failed.");
    } finally {
      setBusy(false);
    }
  }

  async function revealAdminWalletMnemonic(walletId: string) {
    setBusy(true);
    setMessage("");
    try {
      const { response, data } = await fetch(appPath(`/api/admin/wallets/${encodeURIComponent(walletId)}/recovery`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passphrase: adminRecoveryPassphrase }),
      }).then(readApi);
      if (!response.ok) throw new Error(String(data.error ?? "Could not retrieve the recovery phrase."));
      if (typeof data.mnemonic !== "string") throw new Error("Recovery response did not include a valid phrase.");
      setRevealedWalletMnemonic(data.mnemonic);
      setMessage("Recovery phrase revealed. It will be hidden automatically after 30 seconds.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not retrieve the server recovery backup.");
    } finally {
      setAdminRecoveryPassphrase("");
      setBusy(false);
    }
  }

  async function generateAdminRecoveryPassphrase(action: "start" | "rotate") {
    if (action === "rotate" && !window.confirm("Replace the current admin recovery passphrase? The new passphrase will be required for all future recovery views.")) {
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const { response, data } = await fetch(appPath("/api/admin/recovery-passphrase"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      }).then(readApi);
      if (!response.ok) throw new Error(String(data.error ?? "Could not generate an admin recovery passphrase."));
      if (typeof data.passphrase !== "string") throw new Error("Recovery setup did not return a passphrase.");
      setGeneratedRecoveryPassphrase(data.passphrase);
      setRecoveryPassphraseConfirmation("");
      setRecoveryPassphrasePending(action === "start");
      setRecoveryPassphraseConfigured(action === "rotate" ? true : false);
      setMessage(action === "rotate" ? "Passphrase replaced. Save the new value before closing this screen." : "");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not generate an admin recovery passphrase.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmAdminRecoveryPassphrase() {
    if (generatedRecoveryPassphrase !== recoveryPassphraseConfirmation) {
      setMessage("The confirmation must match the generated passphrase.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const { response, data } = await fetch(appPath("/api/admin/recovery-passphrase"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm", passphrase: generatedRecoveryPassphrase }),
      }).then(readApi);
      if (!response.ok) throw new Error(String(data.error ?? "Could not confirm the admin recovery passphrase."));
      setRecoveryPassphraseConfigured(true);
      setRecoveryPassphrasePending(false);
      setGeneratedRecoveryPassphrase("");
      setRecoveryPassphraseConfirmation("");
      setMessage("Admin recovery passphrase configured.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not confirm the admin recovery passphrase.");
    } finally {
      setBusy(false);
    }
  }

  async function copyRecoveryPassphrase() {
    try {
      await navigator.clipboard.writeText(generatedRecoveryPassphrase);
      setMessage("Admin recovery passphrase copied. Store it in a secure password manager.");
    } catch {
      setMessage("Clipboard access failed. Select and copy the displayed passphrase manually.");
    }
  }

  async function resetWalletBalance(walletId: string, asset: string) {
    setBusy(true);
    setMessage("");
    try {
      const { response, data } = await fetch(appPath("/api/admin/wallet-reset"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetWalletId: walletId, asset }),
      }).then(readApi);
      if (!response.ok) throw new Error(String(data.error ?? "Balance reset failed."));
      const reset = typeof data.reset === "string" ? data.reset : "0";
      setMessage(`${formatAssetBalance(reset, asset)} ${getAssetDisplaySymbol(asset)} returned to the admin treasury.`);
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Balance reset failed.");
    } finally {
      setBusy(false);
    }
  }

  async function fundAdminWallet() {
    setBusy(true);
    setMessage("");
    try {
      const { response, data } = await fetch(appPath("/api/admin/self-fund"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ asset: fundingAsset, amount: fundingAmount }),
      }).then(readApi);
      if (!response.ok) throw new Error(String(data.error ?? "Admin funding failed."));
      setMessage(`${fundingAmount} ${fundingAsset} added to your wallet.`);
      setFundingAmount("");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Admin funding failed.");
    } finally {
      setBusy(false);
    }
  }

  async function reconcileSupply() {
    setBusy(true);
    setMessage("");
    try {
      const { response, data } = await fetch(appPath("/api/admin/reconcile")).then(readApi);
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
      const { response, data } = await fetch(appPath("/api/admin/audit")).then(readApi);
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

  async function saveFaucetConfig(asset: SupportedAsset) {
    const draft = faucetConfigs.find((item) => item.asset === asset);
    if (!draft || busy) return;
    setBusy(true);
    setFaucetConfigError("");
    try {
      const amount = draft.dripAmount.trim();
      const dripBase = /^0+(?:[.,]0+)?$/.test(amount) ? "0" : humanAmountToBase(amount, asset);
      const cooldownSec = Number(draft.cooldownSec);
      if (!Number.isSafeInteger(cooldownSec) || cooldownSec < 1 || cooldownSec > 31_536_000) {
        throw new Error("Cooldown must be between 1 second and 365 days.");
      }
      const { response, data } = await fetch(appPath("/api/faucet/config"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ asset, dripBase, cooldownSec }),
      }).then(readApi);
      if (!response.ok) throw new Error(String(data.error ?? "Could not save faucet settings."));
      if (!data.config || typeof data.config !== "object") throw new Error("Faucet settings returned an invalid response.");
      const saved = data.config as { asset?: unknown; dripBase?: unknown; cooldownSec?: unknown };
      const savedDripBase = saved.dripBase;
      const savedCooldownSec = saved.cooldownSec;
      if (saved.asset !== asset || typeof savedDripBase !== "string" || typeof savedCooldownSec !== "number") {
        throw new Error("Faucet settings returned an invalid response.");
      }
      setFaucetConfigs((current) => current.map((item) => item.asset === asset
        ? { ...item, dripAmount: formatAssetBalance(savedDripBase, asset), cooldownSec: String(savedCooldownSec) }
        : item));
      setMessage(`${getAssetDisplaySymbol(asset)} faucet settings saved.`);
    } catch (error) {
      setFaucetConfigError(error instanceof Error ? error.message : "Could not save faucet settings.");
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
      const { response, data } = await fetch(appPath(`/api/support/conversations/${selectedSupportId}/messages`), {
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
      const { response, data } = await fetch(appPath("/api/admin/support"), {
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
      if (!isSupportAgent) await refreshAudit();
    } catch (error) {
      setSupportChatError(error instanceof Error ? error.message : "Could not update conversation status.");
    } finally {
      setSupportChatBusy(false);
    }
  }

  async function deleteSupportChat() {
    if (accessRole !== "ADMIN" || !selectedSupport || supportChatBusy) return;
    const chatId = selectedSupport.id;
    if (!window.confirm("Permanently delete this support chat and all of its messages? This cannot be undone.")) return;

    setSupportChatBusy(true);
    setSupportChatError("");
    try {
      const { response, data } = await fetch(appPath("/api/admin/support"), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: chatId }),
      }).then(readApi);
      if (!response.ok) throw new Error(String(data.error ?? "Could not delete support chat."));

      const remainingThreads = supportThreads.filter((thread) => thread.id !== chatId);
      setSupportThreads(remainingThreads);
      setSelectedSupportId(remainingThreads[0]?.id ?? null);
      setSelectedSupport(null);
      setSupportReply("");
      setSupportChatError("");
      setMessage("Support chat deleted.");
      await refreshAudit();
    } catch (error) {
      setSupportChatError(error instanceof Error ? error.message : "Could not delete support chat.");
    } finally {
      setSupportChatBusy(false);
    }
  }

  if (accessRole !== "ADMIN" && accessRole !== "SUPPORT") {
    return (
      <main className="admin-console admin-access-denied" aria-live="polite">
        <p>Page not found.</p>
      </main>
    );
  }

  return (
    <main className="admin-console">
      <header className="admin-topbar">
        <Button asChild size="sm" variant="ghost" className="admin-wallet-link">
          <Link href="/"><ArrowLeft size={16} /> Wallet</Link>
        </Button>
        <div className="admin-title-block">
          <span className="admin-kicker">{isSupportAgent ? "ULT · CUSTOMER CARE" : "ULT · NETWORK OPERATIONS"}</span>
          <h1>{isSupportAgent ? "Support desk" : "Operations desk"}</h1>
          <p>{isSupportAgent ? "A focused space for wallet conversations." : "A considered view of treasury, wallets, and network activity."}</p>
        </div>
        <div className="admin-topbar-status">
          <Badge><span className="admin-badge-dot" /> ULT NETWORK</Badge>
          <span className={`admin-live-indicator ${supportInboxLive ? "is-live" : ""}`}>
            <i />{supportInboxLive ? "Support live" : "Connecting"}
          </span>
        </div>
      </header>
      {!overview && !isSupportAgent && (
        <div className="admin-access-notice" role="status">
          <ShieldCheck size={18} />
          <span>{accessRole === null ? "Checking workspace access…" : "Administrator access required. Restore and sign in with the administrator wallet."}</span>
        </div>
      )}
      {message && <p className="admin-feedback" role="status">{message}</p>}

      <Tabs value={activeTab} onValueChange={changeAdminTab} orientation="vertical">
        <div className="admin-workspace-layout">
          <aside className="admin-sidebar" aria-label="Admin workspace navigation">
            <div className="admin-sidebar-heading">
              <span className="admin-sidebar-mark"><Building2 size={18} aria-hidden="true" /></span>
              <span><b>Workspace</b><small>{isSupportAgent ? "Support operations" : "Network operations"}</small></span>
            </div>
            <span className="admin-sidebar-label">SECTIONS</span>
            <TabsList
              aria-label={isSupportAgent ? "Support workspace sections" : "Admin workspace sections"}
              className="admin-tabs-list"
            >
              {accessRole !== "SUPPORT" && (
                <TabsTrigger value="overview" className="admin-nav-item">
                  <LayoutDashboard size={17} aria-hidden="true" />
                  <span className="admin-nav-copy"><b>Overview</b><small>Health and activity</small></span>
                  <ChevronRight className="admin-nav-arrow" size={15} aria-hidden="true" />
                </TabsTrigger>
              )}
              <TabsTrigger value="support" className="admin-nav-item">
                <MessageSquareText size={17} aria-hidden="true" />
                <span className="admin-nav-copy"><b>Support</b><small>Wallet conversations</small></span>
                {supportThreads.some((thread) => thread.status === "OPEN") ? (
                  <span className="admin-tab-count">{supportThreads.filter((thread) => thread.status === "OPEN").length}</span>
                ) : (
                  <ChevronRight className="admin-nav-arrow" size={15} aria-hidden="true" />
                )}
              </TabsTrigger>
              {accessRole !== "SUPPORT" && (
                <TabsTrigger value="treasury" className="admin-nav-item">
                  <Landmark size={17} aria-hidden="true" />
                  <span className="admin-nav-copy"><b>Treasury</b><small>Funding and reserves</small></span>
                  <ChevronRight className="admin-nav-arrow" size={15} aria-hidden="true" />
                </TabsTrigger>
              )}
              {accessRole !== "SUPPORT" && (
                <TabsTrigger value="wallets" className="admin-nav-item">
                  <WalletCards size={17} aria-hidden="true" />
                  <span className="admin-nav-copy"><b>Wallets</b><small>Directory and recovery</small></span>
                  <ChevronRight className="admin-nav-arrow" size={15} aria-hidden="true" />
                </TabsTrigger>
              )}
              {accessRole !== "SUPPORT" && (
                <TabsTrigger value="access" className="admin-nav-item">
                  <ShieldCheck size={17} aria-hidden="true" />
                  <span className="admin-nav-copy"><b>Access &amp; audit</b><small>Controls and history</small></span>
                  <ChevronRight className="admin-nav-arrow" size={15} aria-hidden="true" />
                </TabsTrigger>
              )}
            </TabsList>
          </aside>

          <div className="admin-main-column">

        <TabsContent value="overview">
          <div className="admin-section-intro">
            <div>
              <span className="admin-kicker">NETWORK BRIEFING</span>
              <h2>The system, at a glance.</h2>
              <p>Live wallet activity and treasury health, grounded in the internal ledger.</p>
            </div>
            <Badge variant="muted"><span className="network-dot" /> Ult Network · internal ledger</Badge>
          </div>

          <div className="admin-metrics-grid">
            <Card className="admin-stat-card">
              <CardContent className="admin-stat-content">
                <span className="admin-stat-icon"><Users size={19} /></span>
                <div><small>Registered users</small><strong>{overview?.users.toLocaleString() ?? "—"}</strong><span>Wallet profiles</span></div>
              </CardContent>
            </Card>
            <Card className="admin-stat-card">
              <CardContent className="admin-stat-content">
                <span className="admin-stat-icon"><WalletCards size={19} /></span>
                <div><small>Chain wallets</small><strong>{overview?.wallets.toLocaleString() ?? "—"}</strong><span>Across supported chains</span></div>
              </CardContent>
            </Card>
            <Card className="admin-stat-card">
              <CardContent className="admin-stat-content">
                <span className="admin-stat-icon"><Activity size={19} /></span>
                <div><small>Transactions</small><strong>{overview?.transactions.toLocaleString() ?? "—"}</strong><span>Ledger activity</span></div>
              </CardContent>
            </Card>
          </div>

          <div className="admin-overview-grid">
            <Card>
              <CardHeader className="admin-card-header-row">
                <div><CardTitle>Treasury balances</CardTitle><CardDescription>Spendable admin funds are separate from faucet reserves and collected fees.</CardDescription></div>
                <Badge variant="muted">3 accounts · {SUPPORTED_ASSETS.length} assets</Badge>
              </CardHeader>
              <CardContent>
                <div className="admin-treasury-accounts">
                  {([
                    ["ADMIN_TREASURY", "Admin spendable"],
                    ["FAUCET_TREASURY", "Faucet reserve"],
                    ["FEE_COLLECTOR", "Collected fees"],
                  ] as const).map(([kind, label]) => (
                    <section className="admin-treasury-account" key={kind}>
                      <div className="admin-treasury-account-heading">
                        <strong>{label}</strong>
                        <span>{kind === "ADMIN_TREASURY" ? "Assets available for treasury transfers" : kind === "FAUCET_TREASURY" ? "Reserved for system distribution" : "Accumulated network fees"}</span>
                      </div>
                      <div className="admin-treasury-grid">
                        {Object.entries(overview?.treasury[kind] ?? {}).map(([symbol, balance]) => (
                          <div className="admin-treasury-item" key={symbol}>
                            <span className="admin-asset-symbol">{getAssetDisplaySymbol(symbol)}</span>
                            <strong className="truncate" title={`${balance} base units`}>{formatAssetBalance(balance, symbol)}</strong>
                            {/* <small className="truncate">{formatBaseUnits(balance)} base units</small> */}
                          </div>
                        ))}
                        {!overview && <p className="admin-empty-note">Treasury data is available to the administrator wallet.</p>}
                      </div>
                      {kind === "ADMIN_TREASURY" && overview && (
                        <div className="admin-treasury-addresses">
                          {Object.entries(overview.treasuryAddresses).map(([chain, address]) => (
                            <div key={chain}><span>{chain} source</span><code title={address}>{address}</code></div>
                          ))}
                        </div>
                      )}
                    </section>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="admin-reconcile-card">
              <CardHeader>
                <span className="admin-stat-icon"><CircleDollarSign size={19} /></span>
                <CardTitle>Supply reconciliation</CardTitle>
                <CardDescription>Compare minted supply with the ledger before funding operations.</CardDescription>
              </CardHeader>
              <CardContent className="admin-reconcile-content">
                <Button variant="secondary" disabled={busy || !overview} onClick={() => void reconcileSupply()}>
                  <RefreshCw size={15} /> Run reconciliation
                </Button>
                {reconcile && (
                  <div className={`admin-reconcile-result ${reconcile.pass ? "is-pass" : "is-fail"}`} role="status">
                    <Badge variant={reconcile.pass ? "success" : "danger"}>
                      {reconcile.pass ? <CircleCheck size={13} /> : null}
                      {reconcile.pass ? "PASS" : "FAIL"}
                    </Badge>
                    <div>{reconcile.results.map((item) => (
                      <span key={item.asset}>{getAssetDisplaySymbol(item.asset)}<b>{item.ok ? "PASS" : "FAIL"}</b></span>
                    ))}</div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="admin-audit-preview-card">
            <CardHeader className="admin-card-header-row">
              <div><CardTitle>Recent activity</CardTitle><CardDescription>Latest changes recorded by the admin system.</CardDescription></div>
              <Button variant="ghost" size="sm" onClick={() => changeAdminTab("access")}>View audit log <ArrowUpRight size={14} /></Button>
            </CardHeader>
            <CardContent>
              {auditError ? <p className="admin-empty-note" role="status">{auditError}</p> : auditLogs.length === 0 ? (
                <p className="admin-empty-note">No audit activity recorded yet.</p>
              ) : (
                <ul className="admin-audit-preview-list">
                  {auditLogs.slice(0, 4).map((entry) => (
                    <li key={entry.id}>
                      <span className="admin-audit-mark"><Activity size={15} /></span>
                      <span><b>{entry.action.replaceAll("_", " ")}</b><small>{new Date(entry.createdAt).toLocaleString()}</small></span>
                      <code>{JSON.stringify(entry.meta)}</code>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="support">
          <div className="admin-section-intro">
            <div>
              <span className="admin-kicker">CUSTOMER CARE</span>
              <h2>Live support</h2>
              <p>Reply in the wallet’s continuous support chat.</p>
            </div>
            <Badge variant={supportInboxLive ? "success" : "muted"}>
              <span className={supportInboxLive ? "admin-badge-dot is-live" : "admin-badge-dot"} />
              {supportInboxLive ? "Inbox live" : "Connecting"}
            </Badge>
          </div>
          {supportChatError && <p className="admin-feedback" role="status">{supportChatError}</p>}
          <Card className="admin-support-card">
            <CardContent className="py-5">
              <div className="admin-support-layout">
                <nav className="admin-support-threads" aria-label="Support conversations">
                  {supportThreads.length === 0
                    ? <p>{hasSupportAccess ? "No support chats yet." : "Support access required."}</p>
                    : supportThreads.map((thread) => (
                      <button
                        type="button"
                        className={`admin-support-thread ${selectedSupportId === thread.id ? "is-selected" : ""}`}
                        key={thread.id}
                        aria-pressed={selectedSupportId === thread.id}
                        onClick={() => {
                          if (selectedSupportId === thread.id) return;
                          setSelectedSupportId(thread.id);
                          setSelectedSupport(null);
                          setSupportReply("");
                          setSupportChatError("");
                          setSupportThreadLive(false);
                        }}
                      >
                        <span><b>{thread.user.handle ?? thread.userWalletId.slice(0, 12)}</b><small className={`support-status support-status-${thread.status.toLowerCase()}`}>{thread.status}</small></span>
                        <small className="admin-support-preview">{thread.messages[0]?.body ?? "No messages"}</small>
                        <small className="admin-thread-updated">{new Date(thread.updatedAt).toLocaleString()}</small>
                      </button>
                    ))}
                </nav>
                {selectedSupport && selectedSupport.id === selectedSupportId ? (
                  <div className="admin-support-chat">
                    <header className="admin-support-chat-header">
                      <div className="admin-support-identity">
                        <span className="admin-support-avatar">
                          {(selectedSupport.user.handle?.slice(0, 1) ?? "U").toUpperCase()}
                        </span>
                        <div className="admin-support-identity-copy">
                          <div className="admin-support-name-row">
                            <b>{selectedSupport.user.handle ?? "Wallet support"}</b>
                            <Badge variant={selectedSupport.status === "OPEN" ? "success" : "muted"}>
                              {selectedSupport.status}
                            </Badge>
                          </div>
                          <div className="admin-support-wallet-row">
                            <span>Wallet</span>
                            <code title={selectedSupport.userWalletId}>{formatWalletLabel(selectedSupport.userWalletId)}</code>
                            <span aria-hidden="true">·</span>
                            <span>{selectedSupport._count.messages} messages</span>
                          </div>
                        </div>
                      </div>
                      <div className="admin-support-header-actions">
                        <Badge variant={supportThreadLive ? "success" : "muted"}>
                          <span className={`admin-badge-dot ${supportThreadLive ? "is-live" : ""}`} />
                          {supportThreadLive ? "Live" : "Connecting"}
                        </Badge>
                        <Button variant={selectedSupport.status === "OPEN" ? "outline" : "secondary"} size="sm" disabled={supportChatBusy} onClick={() => void toggleSupportStatus()}>
                          {selectedSupport.status === "OPEN" ? "Close chat" : "Reopen"}
                        </Button>
                        {accessRole === "ADMIN" && (
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={supportChatBusy}
                            onClick={() => void deleteSupportChat()}
                          >
                            <Trash2 size={14} />Delete chat
                          </Button>
                        )}
                      </div>
                    </header>
                    <div ref={supportMessagesRef} className="admin-support-messages" aria-label="Support chat history" aria-live="polite">
                      <div className="admin-support-message-stack">
                        {selectedSupport.messages.length === 0 ? (
                          <div className="admin-chat-start-note">
                            <MessageSquareText size={17} />
                            <span>This support chat has no messages yet.</span>
                          </div>
                        ) : selectedSupport.messages.map((item) => (
                          <article className={`admin-support-message ${item.senderRole === "ADMIN" ? "is-admin" : ""}`} key={item.id}>
                            <small>{item.senderRole === "ADMIN" ? "Ult Support" : selectedSupport.user.handle ?? "User"} · {new Date(item.createdAt).toLocaleString()}</small>
                            <p>{item.body}</p>
                          </article>
                        ))}
                      </div>
                    </div>
                    <div className="admin-support-composer-wrap">
                      <div className="admin-support-composer-meta">
                        <span>Replying as Ult Support</span>
                        <span>{supportReply.length}/2000</span>
                      </div>
                      <form className="admin-support-composer" onSubmit={(event) => void sendSupportReply(event)}>
                        <Input
                          value={supportReply}
                          onChange={(event) => setSupportReply(event.target.value)}
                          placeholder={selectedSupport.status === "CLOSED" ? "Reopen chat to reply" : "Write a reply…"}
                          maxLength={2000}
                          disabled={supportChatBusy || selectedSupport.status === "CLOSED"}
                          aria-label="Reply to support chat"
                        />
                        <Button type="submit" size="sm" disabled={supportChatBusy || selectedSupport.status === "CLOSED" || !supportReply.trim()}>
                          Send <Send size={14} />
                        </Button>
                      </form>
                    </div>
                  </div>
                ) : (
                  <div className="admin-support-empty">
                    {supportThreadLoading ? (
                      <>
                        <span className="admin-chat-loading-mark"><RefreshCw size={18} /></span>
                        <b>Opening support chat</b>
                        <span>Loading the full conversation and connecting live updates.</span>
                      </>
                    ) : hasSupportAccess && selectedSupportId ? (
                      <>
                        <MessageSquareText size={22} />
                        <b>Chat could not be opened</b>
                        <span>Check the connection and try loading this conversation again.</span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSupportChatError("");
                            setSupportThreadRetry((attempt) => attempt + 1);
                          }}
                        >
                          <RefreshCw size={14} /> Retry
                        </Button>
                      </>
                    ) : (
                      <>
                        <MessageSquareText size={22} />
                        <b>{hasSupportAccess ? "Select a support chat" : "Support access required"}</b>
                        <span>{hasSupportAccess ? "Choose a wallet conversation to view its history and reply." : "Sign in with an authorized support or administrator wallet to open the inbox."}</span>
                      </>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="treasury">
          <div className="admin-section-intro">
            <div>
              <span className="admin-kicker">FUND MANAGEMENT</span>
              <h2>Treasury operations</h2>
              <p>All funding actions are signed locally and recorded in the ledger.</p>
            </div>
            <Badge variant="muted"><ShieldCheck size={13} /> Authorized access</Badge>
          </div>
          <div className="admin-forms-grid">
            <Card>
              <CardHeader>
                <CardTitle>Send assets</CardTitle>
                <CardDescription>Enter a human-readable amount, such as 1 or 0.5. The asset’s units are converted on submission.</CardDescription>
              </CardHeader>
              <CardContent>
                <form className="admin-form-grid" onSubmit={(event) => { event.preventDefault(); void send(); }}>
                  <div className="admin-field">
                    <label htmlFor="treasury-asset">Asset</label>
                    <Select value={asset} onValueChange={setAsset}>
                      <SelectTrigger id="treasury-asset" className="admin-select" aria-label="Asset">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SUPPORTED_ASSETS.map((name) => {
                          return <SelectItem key={name} value={name}>{getAssetDisplayName(name)}</SelectItem>;
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                  <label className="admin-field admin-field-wide">Recipient wallet
                    <Input value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Paste a registered wallet address" autoComplete="off" />
                  </label>
                  <label className="admin-field">Amount ({getAssetDisplaySymbol(asset)})
                    <Input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="e.g. 1 or 0.5" inputMode="decimal" />
                  </label>
                  <label className="admin-field">Admin passcode
                    <Input value={passcode} onChange={(event) => setPasscode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit passcode" type="password" inputMode="numeric" maxLength={6} autoComplete="current-password" />
                  </label>
                  <Button type="submit" size="lg" className="admin-form-action" disabled={busy || !overview}>
                    <Send size={16} /> Send assets
                  </Button>
                </form>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Bulk airdrop</CardTitle>
                <CardDescription>Distribute human-readable asset amounts to multiple wallets with one signed CSV batch.</CardDescription>
              </CardHeader>
              <CardContent>
                <form className="admin-form-grid" onSubmit={(event) => { event.preventDefault(); void submitAirdrop(); }}>
                  <p className="admin-form-hint admin-field-wide">One row per wallet. Enter coin amounts directly; for example, 1 ETH or 0.5 SOL.</p>
                  <label className="admin-field admin-field-wide" htmlFor="airdrop-csv">CSV · address, asset, amount
                    <Textarea id="airdrop-csv" value={airdropCsv} onChange={(event) => setAirdropCsv(event.target.value)} placeholder={"address,asset,amount\n0x...,ETH,1\n0x...,SOL,0.5"} />
                  </label>
                  <label className="admin-field admin-field-wide">Admin passcode
                    <Input value={passcode} onChange={(event) => setPasscode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit passcode" type="password" inputMode="numeric" maxLength={6} autoComplete="current-password" />
                  </label>
                  <Button type="submit" size="lg" className="admin-form-action" disabled={busy || !overview}>
                    <Send size={16} /> Sign bulk airdrop
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
          <Card className="admin-faucet-settings-card">
            <CardHeader>
              <CardTitle>Faucet drip settings</CardTitle>
              <CardDescription>
                Configure per-asset drip amounts and cooldowns. Zero disables a drip; claims remain disabled until a funded faucet workflow is enabled.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {faucetConfigError && <p className="admin-feedback" role="alert">{faucetConfigError}</p>}
              {faucetConfigs.length === 0 ? (
                <p className="admin-empty-note">{overview ? "Faucet settings are unavailable." : "Administrator access required."}</p>
              ) : (
                <div className="admin-faucet-list">
                  {faucetConfigs.map((config) => (
                    <form
                      className="admin-faucet-row"
                      key={config.asset}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void saveFaucetConfig(config.asset);
                      }}
                    >
                      <div className="admin-faucet-asset">
                        <b>{getAssetDisplayName(config.asset)}</b>
                        <small>Reserve: {formatAssetBalance(config.reserveBase, config.asset)}</small>
                      </div>
                      <label className="admin-field">Drip amount ({getAssetDisplaySymbol(config.asset)})
                        <Input
                          value={config.dripAmount}
                          onChange={(event) => setFaucetConfigs((current) => current.map((item) =>
                            item.asset === config.asset ? { ...item, dripAmount: event.target.value } : item))}
                          placeholder="0 to disable"
                          inputMode="decimal"
                          disabled={busy}
                        />
                      </label>
                      <label className="admin-field">Cooldown (seconds)
                        <Input
                          value={config.cooldownSec}
                          onChange={(event) => setFaucetConfigs((current) => current.map((item) =>
                            item.asset === config.asset ? { ...item, cooldownSec: event.target.value } : item))}
                          inputMode="numeric"
                          disabled={busy}
                        />
                      </label>
                      <Button type="submit" size="sm" variant="outline" disabled={busy || !overview}>
                        Save
                      </Button>
                    </form>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="wallets">
          <div className="admin-section-intro">
            <div>
              <span className="admin-kicker">WALLET DIRECTORY</span>
              <h2>Created wallets</h2>
              <p>Review registered addresses, return user balances to treasury, and replenish your administrator wallet.</p>
            </div>
          </div>
          <div className="admin-overview-grid">
            <Card>
              <CardHeader>
                <CardTitle>Wallet management</CardTitle>
                <CardDescription>Return moves a selected user&apos;s full ledger balance to the admin treasury. Server recovery phrases require an administrator session and the admin recovery passphrase.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="admin-recovery-setup">
                  <p className="admin-recovery-note">
                    The server stores wallet phrases only as AES-256-GCM ciphertext. Set up and save an admin recovery passphrase to view them; it is shown once when generated. Users can still view their own local phrase with their six-digit passcode.
                  </p>
                  {recoveryEncryptionConfigured === false ? (
                    <p className="admin-recovery-note">Server recovery is disabled until `WALLET_BACKUP_ENCRYPTION_KEY` is configured.</p>
                  ) : generatedRecoveryPassphrase ? (
                    <div className="admin-recovery-panel">
                      <code>{generatedRecoveryPassphrase}</code>
                      <Button type="button" size="sm" variant="outline" onClick={() => void copyRecoveryPassphrase()}>
                        Copy passphrase
                      </Button>
                      {recoveryPassphrasePending ? (
                        <>
                          <Input
                            value={recoveryPassphraseConfirmation}
                            onChange={(event) => setRecoveryPassphraseConfirmation(event.target.value)}
                            placeholder="Re-enter the generated passphrase to confirm it is saved"
                            type="password"
                            autoComplete="new-password"
                          />
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy || recoveryPassphraseConfirmation !== generatedRecoveryPassphrase}
                            onClick={() => void confirmAdminRecoveryPassphrase()}
                          >
                            Confirm saved passphrase
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setGeneratedRecoveryPassphrase("")}
                        >
                          I saved the new passphrase
                        </Button>
                      )}
                    </div>
                  ) : recoveryPassphraseConfigured === null ? (
                    <p className="admin-recovery-note">Admin recovery status is unavailable.</p>
                  ) : recoveryPassphraseConfigured ? (
                    <div className="admin-recovery-form">
                      <span className="admin-recovery-note">Admin recovery is configured. Keep the passphrase in a secure password manager.</span>
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void generateAdminRecoveryPassphrase("rotate")}>
                        Replace passphrase
                      </Button>
                    </div>
                  ) : (
                    <div className="admin-recovery-form">
                      <span className="admin-recovery-note">
                        {recoveryPassphrasePending ? "A setup is pending. Generate a replacement if the passphrase was lost before confirmation." : "Generate the one-time admin recovery passphrase."}
                      </span>
                      <Button type="button" size="sm" disabled={busy} onClick={() => void generateAdminRecoveryPassphrase("start")}>
                        {recoveryPassphrasePending ? "Generate replacement" : "Generate passphrase"}
                      </Button>
                    </div>
                  )}
                </div>
                {adminWallets.length === 0 ? (
                  <p className="admin-empty-note">{overview ? "No created wallets yet." : "Admin access required."}</p>
                ) : (
                  <>
                    <div className="admin-wallet-toolbar">
                      <label className="admin-wallet-search" htmlFor="wallet-directory-search">
                        <Search size={16} aria-hidden="true" />
                        <Input
                          id="wallet-directory-search"
                          type="search"
                          value={walletSearch}
                          onChange={(event) => {
                            setWalletSearch(event.target.value);
                            setWalletPage(1);
                            clearWalletDetails();
                          }}
                          placeholder="Search wallet, handle, or address"
                          aria-label="Search wallets by handle, ID, or address"
                        />
                      </label>
                      <span aria-live="polite">{filteredAdminWallets.length} {filteredAdminWallets.length === 1 ? "wallet" : "wallets"}</span>
                    </div>
                    {filteredAdminWallets.length === 0 ? (
                      <p className="admin-empty-note">No wallets match &quot;{walletSearch.trim()}&quot;.</p>
                    ) : (
                      <>
                        <div className="admin-wallet-list">
                          {pageWallets.map((row) => {
                            const detailsExpanded = expandedWalletId === row.walletId;
                            return (
                              <article className="admin-wallet-row" key={row.walletId}>
                                <div className="admin-wallet-summary">
                                  <div className="admin-wallet-identity">
                                    <b>{row.handle ?? formatWalletLabel(row.walletId)}</b>
                                    <small>{formatWalletLabel(row.walletId)} · {row.createdAt.slice(0, 10)} · {row.frozen ? "Frozen" : "Active"}</small>
                                  </div>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="admin-wallet-details-toggle"
                                    aria-expanded={detailsExpanded}
                                    aria-controls={`wallet-details-${row.walletId}`}
                                    onClick={() => toggleWalletDetails(row.walletId)}
                                  >
                                    {detailsExpanded ? "Hide details" : "Show details"}
                                    <ChevronDown size={15} aria-hidden="true" />
                                  </Button>
                                </div>
                                <div
                                  id={`wallet-details-${row.walletId}`}
                                  className="admin-wallet-details"
                                  hidden={!detailsExpanded}
                                >
                                  <section className="admin-wallet-detail-section" aria-label="Network addresses">
                                    <div className="admin-wallet-detail-heading">
                                      <h3>Network addresses</h3>
                                      <span>{Object.values(row.addresses).filter(Boolean).length} networks</span>
                                    </div>
                                    <div className="admin-wallet-addresses">
                                      {SUPPORTED_CHAINS.map((chain) => {
                                        const walletAddress = row.addresses[chain];
                                        return walletAddress ? (
                                          <div key={chain}>
                                            <b>{chain}</b>
                                            <code title={walletAddress}>{walletAddress}</code>
                                          </div>
                                        ) : null;
                                      })}
                                    </div>
                                  </section>
                                  <section className="admin-wallet-detail-section" aria-label="Server recovery">
                                    <div className="admin-wallet-detail-heading">
                                      <h3>Server recovery</h3>
                                      <span>{row.hasRecoveryBackup ? "Encrypted backup" : "No backup"}</span>
                                    </div>
                                    <div className="admin-wallet-recovery">
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={!row.hasRecoveryBackup || recoveryPassphraseConfigured !== true}
                                        onClick={() => {
                                          setRecoveryWalletId(row.walletId);
                                          setAdminRecoveryPassphrase("");
                                          setRevealedWalletMnemonic("");
                                        }}
                                      >
                                        {!row.hasRecoveryBackup
                                          ? "No server backup yet"
                                          : recoveryPassphraseConfigured === true
                                            ? "View server recovery phrase"
                                            : "Configure admin recovery first"}
                                      </Button>
                                      {recoveryWalletId === row.walletId && (
                                        <div className="admin-recovery-panel">
                                          <p className="admin-recovery-note">
                                            This phrase is decrypted on the server only after validating your admin session and recovery passphrase. Access is recorded in the audit log. The user&apos;s local copy remains protected by their six-digit passcode.
                                          </p>
                                          {revealedWalletMnemonic ? (
                                            <div className="admin-recovery-result">
                                              <code>{revealedWalletMnemonic}</code>
                                              <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() => {
                                                  setRecoveryWalletId(null);
                                                  setRevealedWalletMnemonic("");
                                                }}
                                              >
                                                Hide
                                              </Button>
                                            </div>
                                          ) : (
                                            <div className="admin-recovery-form">
                                              <Input
                                                value={adminRecoveryPassphrase}
                                                onChange={(event) => setAdminRecoveryPassphrase(event.target.value)}
                                                placeholder="Admin recovery passphrase"
                                                type="password"
                                                autoComplete="off"
                                              />
                                              <Button type="button" size="sm" disabled={busy || adminRecoveryPassphrase.length < 32} onClick={() => void revealAdminWalletMnemonic(row.walletId)}>
                                                Reveal
                                              </Button>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </section>
                                  <section className="admin-wallet-detail-section" aria-label="Wallet balances">
                                    <div className="admin-wallet-detail-heading">
                                      <h3>Asset balances</h3>
                                      <span>{SUPPORTED_ASSETS.length} assets · funded first</span>
                                    </div>
                                    <p className="admin-wallet-balance-help">Return transfers the full available balance to the admin treasury.</p>
                                    <div className="admin-wallet-balances">
                                      {[...SUPPORTED_ASSETS]
                                        .sort((left, right) => {
                                          const leftBalance = BigInt(row.balances[left] ?? "0");
                                          const rightBalance = BigInt(row.balances[right] ?? "0");
                                          return leftBalance === rightBalance ? 0 : leftBalance > rightBalance ? -1 : 1;
                                        })
                                        .map((asset) => {
                                          const balanceBase = row.balances[asset] ?? "0";
                                          const hasBalance = BigInt(balanceBase) > 0n;
                                          return (
                                            <div className={`admin-wallet-balance-card ${hasBalance ? "has-balance" : ""}`} key={asset}>
                                              <b>{getAssetDisplayName(asset)}</b>
                                              <strong>{formatAssetBalance(balanceBase, asset)}</strong>
                                              <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                disabled={busy || !hasBalance}
                                                onClick={() => {
                                                  const balance = formatAssetBalance(balanceBase, asset);
                                                  const walletLabel = row.handle ?? formatWalletLabel(row.walletId);
                                                  const assetLabel = getAssetDisplayName(asset);
                                                  if (!window.confirm(`Return ${balance} ${assetLabel} from ${walletLabel} to the admin treasury?`)) return;
                                                  void resetWalletBalance(row.walletId, asset);
                                                }}
                                              >
                                                Return
                                              </Button>
                                            </div>
                                          );
                                        })}
                                    </div>
                                  </section>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                        <div className="admin-wallet-pagination">
                          <span>Showing {firstWalletIndex}-{lastWalletIndex} of {filteredAdminWallets.length}</span>
                          <div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={currentWalletPage === 1}
                              onClick={() => {
                                setWalletPage(currentWalletPage - 1);
                                clearWalletDetails();
                              }}
                            >
                              <ChevronLeft size={15} aria-hidden="true" /> Previous
                            </Button>
                            <span>Page {currentWalletPage} of {walletPageCount}</span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={currentWalletPage === walletPageCount}
                              onClick={() => {
                                setWalletPage(currentWalletPage + 1);
                                clearWalletDetails();
                              }}
                            >
                              Next <ChevronRight size={15} aria-hidden="true" />
                            </Button>
                          </div>
                        </div>
                      </>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Platform controls</CardTitle>
                <CardDescription>Lock transfers or choose the default wallet-creation method.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="admin-form-grid">
                  <div className="admin-field admin-field-wide">
                    <label htmlFor="transfer-lock">Wallet transfers</label>
                    <Select
                      value={transferLocked ? "locked" : "open"}
                      onValueChange={(value) => void updatePlatformSettings(value === "locked", walletCreationMethod)}
                    >
                      <SelectTrigger id="transfer-lock" className="admin-select"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="open">Transfers enabled</SelectItem>
                        <SelectItem value="locked">Transfers locked</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="admin-field admin-field-wide">
                    <label htmlFor="creation-method">Wallet creation</label>
                    <Select
                      value={walletCreationMethod}
                      onValueChange={(value) => void updatePlatformSettings(transferLocked, value as "mnemonic" | "passcode")}
                    >
                      <SelectTrigger id="creation-method" className="admin-select"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="mnemonic">Recovery phrase challenge</SelectItem>
                        <SelectItem value="passcode">Passcode only</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <form className="admin-funding-form admin-form-grid" onSubmit={(event) => { event.preventDefault(); void fundAdminWallet(); }}>
                  <div className="admin-field">
                    <label htmlFor="admin-funding-asset">Fund asset</label>
                    <Select
                      value={fundingAsset}
                      onValueChange={(value) => {
                        if (isSupportedAsset(value)) setFundingAsset(value);
                      }}
                    >
                      <SelectTrigger id="admin-funding-asset" className="admin-select"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {SUPPORTED_ASSETS.map((symbol) => {
                          return <SelectItem key={symbol} value={symbol}>{getAssetDisplayName(symbol)}</SelectItem>;
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                  <label className="admin-field" htmlFor="admin-funding-amount">Amount ({fundingAsset})
                    <Input
                      id="admin-funding-amount"
                      value={fundingAmount}
                      onChange={(event) => setFundingAmount(event.target.value)}
                      placeholder="e.g. 1 or 0.5"
                      inputMode="decimal"
                    />
                  </label>
                  <p className="admin-form-hint admin-field-wide">
                    Available admin treasury: {overview
                      ? `${formatAssetBalance(overview.treasury.ADMIN_TREASURY[fundingAsset] ?? "0", fundingAsset)} ${fundingAsset}`
                      : "Loading balance…"}
                  </p>
                  <Button type="submit" size="lg" className="admin-form-action" disabled={busy || !overview || !fundingAmount.trim()}>
                    <WalletCards size={16} /> Fund my wallet
                  </Button>
                  <p className="admin-form-hint admin-field-wide">If treasury funds are low, return a user balance from the wallet directory above.</p>
                </form>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="access">
          <div className="admin-section-intro">
            <div>
              <span className="admin-kicker">SECURITY &amp; HISTORY</span>
              <h2>Access and audit</h2>
              <p>Review administrative actions and manage wallet access.</p>
            </div>
          </div>
          <div className="admin-access-grid">
            <Card>
              <CardHeader>
                <CardTitle>Wallet access</CardTitle>
                <CardDescription>Freeze a wallet to block transfers, or restore access.</CardDescription>
              </CardHeader>
              <CardContent>
                <form className="admin-form-grid" onSubmit={(event) => { event.preventDefault(); void updateFreezeState(); }}>
                  <label className="admin-field admin-field-wide">Wallet address
                    <Input value={freezeAddress} onChange={(event) => setFreezeAddress(event.target.value)} placeholder="Wallet address" autoComplete="off" />
                  </label>
                  <div className="admin-field admin-field-wide">
                    <label htmlFor="wallet-access-action">Action</label>
                    <Select
                      value={freeze ? "freeze" : "unfreeze"}
                      onValueChange={(value) => setFreeze(value === "freeze")}
                    >
                      <SelectTrigger id="wallet-access-action" className="admin-select" aria-label="Action">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="freeze">Freeze wallet</SelectItem>
                        <SelectItem value="unfreeze">Unfreeze wallet</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Button type="submit" variant={freeze ? "danger" : "secondary"} className="admin-form-action" disabled={busy || !overview}>
                    <ShieldCheck size={16} /> {freeze ? "Freeze wallet" : "Restore wallet access"}
                  </Button>
                </form>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="admin-card-header-row">
                <div><CardTitle>Audit log</CardTitle><CardDescription>Recent treasury, access, and support actions.</CardDescription></div>
                <Button variant="outline" size="sm" disabled={busy} onClick={() => void refreshAudit()}>
                  <RefreshCw size={14} /> Refresh
                </Button>
              </CardHeader>
              <CardContent>
                {auditError ? <p className="admin-empty-note" role="status">{auditError}</p> : auditLogs.length === 0 ? (
                  <p className="admin-empty-note">No audit events available.</p>
                ) : (
                  <ul className="admin-audit-list">
                    {auditLogs.map((entry) => (
                      <li key={entry.id}>
                        <b>{entry.action.replaceAll("_", " ")}</b>
                        <small>{new Date(entry.createdAt).toLocaleString()}</small>
                        <code>{JSON.stringify(entry.meta)}</code>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
          </div>
        </div>
      </Tabs>
    </main>
  );
}
