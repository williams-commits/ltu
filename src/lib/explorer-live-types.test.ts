import { describe, expect, it } from "vitest";
import { hasPublicExplorerData, type LiveExplorerNetwork } from "@/lib/explorer-live-types";

function network(overrides: Partial<LiveExplorerNetwork>): LiveExplorerNetwork {
  return {
    chain: "BTC",
    name: "Bitcoin Mainnet",
    source: "test provider",
    status: "online",
    error: null,
    height: null,
    blocks: [],
    transactions: [],
    ...overrides,
  };
}

describe("public Explorer network visibility", () => {
  it("excludes unavailable and empty networks", () => {
    expect(hasPublicExplorerData(network({ status: "unavailable", height: 1 }))).toBe(false);
    expect(hasPublicExplorerData(network({}))).toBe(false);
  });

  it("includes online or degraded networks with public data", () => {
    expect(hasPublicExplorerData(network({ height: 1 }))).toBe(true);
    expect(hasPublicExplorerData(network({ status: "degraded", blocks: [{ chain: "BTC", height: 1, hash: "hash", timestamp: null, transactionCount: 0 }] }))).toBe(true);
    expect(hasPublicExplorerData(network({ transactions: [{ chain: "BTC", id: "tx", blockHeight: 1, timestamp: null, status: "confirmed", from: null, to: null, valueBase: null, feeBase: null, gasUsedBase: null, inputCount: null, outputCount: null, coinbase: false, confirmations: null }] }))).toBe(true);
  });
});
