import { describe, expect, it } from "vitest";
import { getExplorerChainForAsset, getExplorerNetwork } from "./explorer-networks";

describe("explorer network profiles", () => {
  it.each([
    ["ETH", "Ethereum", "ETH", "Block", "Block height", "Transaction hash", true],
    ["BTC", "Bitcoin", "BTC", "Block", "Block height", "Transaction ID (TxID)", true],
    ["SOL", "Solana", "SOL", "Slot", "Slot", "Signature", false],
    ["CRO", "Cronos", "CRO", "Block", "Block height", "Transaction hash", true],
    ["USDC", "Ethereum", "ETH", "Block", "Block height", "Transaction hash", true],
  ])("maps %s to the %s network profile", (asset, name, chain, blockLabel, heightLabel, transactionIdLabel, supportsConfirmations) => {
    const mappedChain = getExplorerChainForAsset(asset);
    expect(mappedChain).toBe(chain);
    expect(getExplorerNetwork(mappedChain ?? "")).toMatchObject({
      name,
      blockLabel,
      heightLabel,
      transactionIdLabel,
      supportsConfirmations,
    });
  });

  it("returns no network profile for unsupported assets or chains", () => {
    expect(getExplorerChainForAsset("UNKNOWN")).toBeNull();
    expect(getExplorerNetwork("UNKNOWN")).toBeNull();
  });
});
