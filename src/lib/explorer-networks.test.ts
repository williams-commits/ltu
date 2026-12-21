import { describe, expect, it } from "vitest";
import { getExplorerChainForAsset, getExplorerNetwork } from "./explorer-networks";

describe("explorer network profiles", () => {
  it.each([
    ["ETH", "Ethereum", "ETH", "Block", "Block height", "Transaction hash", true],
    ["BTC", "Bitcoin", "BTC", "Block", "Block height", "Transaction ID (TxID)", true],
    ["SOL", "Solana", "SOL", "Slot", "Slot", "Signature", false],
    ["CRO", "Cronos", "CRO", "Block", "Block height", "Transaction hash", true],
    ["USDC", "Ethereum", "ETH", "Block", "Block height", "Transaction hash", true],
    ["BNB", "BNB Smart Chain", "BNB", "Block", "Block height", "Transaction hash", true],
    ["USDT_ETH", "Ethereum", "ETH", "Block", "Block height", "Transaction hash", true],
    ["USDT_SOL", "Solana", "SOL", "Slot", "Slot", "Signature", false],
    ["USDT_BNB", "BNB Smart Chain", "BNB", "Block", "Block height", "Transaction hash", true],
    ["TRX", "Tron", "TRON", "Block", "Block height", "Transaction ID", true],
    ["USDT_TRON", "Tron", "TRON", "Block", "Block height", "Transaction ID", true],
    ["DOGE", "Dogecoin", "DOGE", "Block", "Block height", "Transaction ID (TxID)", true],
    ["LTC", "Litecoin", "LTC", "Block", "Block height", "Transaction ID (TxID)", true],
    ["XRP", "XRP Ledger", "XRP", "Ledger", "Ledger index", "Transaction hash", true],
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

  it("builds chain-specific public explorer lookup URLs", () => {
    expect(getExplorerNetwork("BNB")?.transactionUrl("0xabc")).toBe("https://bscscan.com/tx/0xabc");
    expect(getExplorerNetwork("TRON")?.transactionUrl("abc")).toBe("https://tronscan.org/#/transaction/abc");
    expect(getExplorerNetwork("DOGE")?.transactionUrl("abc")).toBe("https://blockchair.com/dogecoin/transaction/abc");
    expect(getExplorerNetwork("LTC")?.transactionUrl("abc")).toBe("https://blockchair.com/litecoin/transaction/abc");
    expect(getExplorerNetwork("XRP")?.transactionUrl("abc")).toBe("https://xrpscan.com/tx/abc");
  });
});
