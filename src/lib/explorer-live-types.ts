export type LiveExplorerChain = "BTC" | "ETH" | "SOL";

export type LiveExplorerStatus = "online" | "degraded" | "unavailable";

export type LiveTransactionStatus = "success" | "failed" | "confirmed" | "finalized" | "pending";

export type LiveExplorerBlock = {
  chain: LiveExplorerChain;
  height: number;
  hash: string;
  timestamp: string | null;
  transactionCount: number;
};

export type LiveExplorerTransaction = {
  chain: LiveExplorerChain;
  id: string;
  blockHeight: number;
  timestamp: string | null;
  status: LiveTransactionStatus;
  from: string | null;
  to: string | null;
  valueBase: string | null;
  feeBase: string | null;
  gasUsedBase: string | null;
  inputCount: number | null;
  outputCount: number | null;
  coinbase: boolean;
  confirmations: number | null;
};

export type LiveExplorerTransactionDetail = {
  transaction: LiveExplorerTransaction;
  networkName: string;
  source: string;
  blockHash: string | null;
  details:
    | {
        chain: "BTC";
        inputs: { address: string | null; valueBase: string | null; coinbase: boolean }[];
        outputs: { address: string | null; valueBase: string }[];
        size: number | null;
        weight: number | null;
      }
    | {
        chain: "ETH";
        nonce: string;
        gasLimitBase: string;
        gasPriceBase: string;
        inputData: string;
        contractAddress: string | null;
        logCount: number;
      }
    | {
        chain: "SOL";
        accountKeys: string[];
        instructionCount: number;
        logs: string[];
        executionError: string | null;
      };
};

export type LiveExplorerNetwork = {
  chain: LiveExplorerChain;
  name: string;
  source: string;
  status: LiveExplorerStatus;
  error: string | null;
  height: number | null;
  blocks: LiveExplorerBlock[];
  transactions: LiveExplorerTransaction[];
};

export function hasPublicExplorerData(
  network: LiveExplorerNetwork,
): network is LiveExplorerNetwork & { status: "online" | "degraded" } {
  return network.status !== "unavailable" &&
    (network.height !== null || network.blocks.length > 0 || network.transactions.length > 0);
}

export type LiveExplorerSnapshot = {
  fetchedAt: string;
  networks: LiveExplorerNetwork[];
};
