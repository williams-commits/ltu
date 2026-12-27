"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, RefreshCw } from "lucide-react";
import { AssetLogo } from "@/components/asset-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getExplorerNetwork } from "@/lib/explorer-networks";
import { appPath } from "@/lib/app-path";
import { hasPublicExplorerData } from "@/lib/explorer-live-types";
import type {
  LiveExplorerChain,
  LiveExplorerNetwork,
  LiveExplorerSnapshot,
} from "@/lib/explorer-live-types";

const NETWORK_ORDER: LiveExplorerChain[] = ["BTC", "ETH", "SOL"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSnapshot(value: unknown): value is LiveExplorerSnapshot {
  return isRecord(value) &&
    typeof value.fetchedAt === "string" &&
    Array.isArray(value.networks) &&
    value.networks.every((network) =>
      isRecord(network) &&
      NETWORK_ORDER.includes(network.chain as LiveExplorerChain) &&
      ["online", "degraded", "unavailable"].includes(String(network.status)) &&
      Array.isArray(network.blocks) &&
      Array.isArray(network.transactions),
    );
}

function short(value: string) {
  return value.length > 22 ? `${value.slice(0, 10)}…${value.slice(-8)}` : value;
}

function formatTime(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
}

function statusLabel(status: "online" | "degraded") {
  return status === "online" ? "Online" : "Limited";
}

function networkStatusVariant(status: "online" | "degraded") {
  return status === "online" ? "success" : "default";
}

export function LivePublicExplorer({
  onSnapshotChange,
}: {
  onSnapshotChange: (snapshot: LiveExplorerSnapshot) => void;
}) {
  const [snapshot, setSnapshot] = useState<LiveExplorerSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshError, setRefreshError] = useState("");

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(appPath("/api/explorer/live"), { cache: "no-store", signal });
      const result: unknown = await response.json();
      if (!response.ok) {
        const message = isRecord(result) && typeof result.error === "string"
          ? result.error
          : "Public-chain data could not be loaded.";
        throw new Error(message);
      }
      if (!isSnapshot(result)) throw new Error("Public-chain provider returned an invalid response.");
      setSnapshot(result);
      onSnapshotChange(result);
      setRefreshError("");
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setRefreshError(reason instanceof Error ? reason.message : "Public-chain data could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [onSnapshotChange]);

  useEffect(() => {
    const controller = new AbortController();
    const initialRequest = window.setTimeout(() => void refresh(controller.signal), 0);
    const timer = window.setInterval(() => void refresh(controller.signal), 30_000);
    return () => {
      window.clearTimeout(initialRequest);
      window.clearInterval(timer);
      controller.abort();
    };
  }, [refresh]);

  const networks = NETWORK_ORDER.map((chain) =>
    snapshot?.networks.find((network) => network.chain === chain) ?? null,
  );
  const availableNetworks = networks.filter(
    (network): network is LiveExplorerNetwork & { status: "online" | "degraded" } =>
      network !== null && hasPublicExplorerData(network),
  );
  const fetchedAt = snapshot ? formatTime(snapshot.fetchedAt) : null;
  return (
    <section className="explorer-public-section" aria-labelledby="explorer-public-heading">
      <div className="explorer-section-heading explorer-public-heading">
        <div>
          <h3 id="explorer-public-heading">Public mainnet data</h3>
          <p>
            Read-only blocks and transactions · refreshes every 30 seconds
            {fetchedAt && ` · Updated ${fetchedAt}`}
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-label="Refresh public chain data"
          onClick={() => void refresh()}
          disabled={loading}
        >
          <RefreshCw size={14} />Refresh
        </Button>
      </div>

      {refreshError && <p className="explorer-error" role="alert">{refreshError}</p>}

      <div className="explorer-live-network-grid">
        {availableNetworks.map((network) => {
          const profile = getExplorerNetwork(network.chain);
          return (
            <Card className="explorer-live-network-card" key={network.chain}>
              <CardHeader>
                <div className="explorer-live-network-title">
                  <AssetLogo symbol={network.chain} size="sm" />
                  <CardTitle>{network.name}</CardTitle>
                  <Badge variant={networkStatusVariant(network.status)}>{statusLabel(network.status)}</Badge>
                </div>
                <CardDescription>{network.source}</CardDescription>
              </CardHeader>
              <CardContent>
                {network.height !== null && (
                  <div className="explorer-live-height">
                    <small>Latest {profile?.heightLabel.toLowerCase() ?? "height"}</small>
                    <strong>#{network.height.toLocaleString()}</strong>
                  </div>
                )}
                {network.blocks.length > 0 && (
                  <span className="explorer-live-source">
                    <Activity size={12} />
                    {network.blocks.length} recent {profile?.heightLabel === "Slot" ? "slots" : "blocks"} loaded
                  </span>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="explorer-live-block-grid">
        {availableNetworks.filter((network) => network.blocks.length > 0).map((network) => {
          const profile = getExplorerNetwork(network.chain);
          return (
            <Card className="explorer-live-block-card" key={network.chain}>
              <CardHeader>
                <CardTitle>{network.name}</CardTitle>
                <CardDescription>Latest {profile?.heightLabel.toLowerCase() ?? "height"}</CardDescription>
              </CardHeader>
              <CardContent>
                {network.blocks.map((block) => {
                  const timestamp = formatTime(block.timestamp);
                  return (
                    <div className="explorer-live-block-row" key={`${block.chain}:${block.height}`}>
                      <span>
                        <strong>#{block.height.toLocaleString()}</strong>
                        <small>
                          {block.transactionCount.toLocaleString()} transactions
                          {timestamp && ` · ${timestamp}`}
                        </small>
                      </span>
                      <code className="explorer-live-block-hash" title={block.hash}>{short(block.hash)}</code>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
