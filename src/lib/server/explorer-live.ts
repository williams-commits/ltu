import type {
  LiveExplorerBlock,
  LiveExplorerChain,
  LiveExplorerNetwork,
  LiveExplorerSnapshot,
  LiveExplorerTransactionDetail,
  LiveExplorerTransaction,
} from "@/lib/explorer-live-types";

const FETCH_TIMEOUT_MS = 8_000;
const SNAPSHOT_CACHE_MS = 15_000;
const BLOCK_COUNT = 4;
const TRANSACTION_COUNT = 60;

const NETWORKS = {
  BTC: {
    name: "Bitcoin Mainnet",
    source: "Blockstream Esplora",
  },
  ETH: {
    name: "Ethereum Mainnet",
    source: "PublicNode JSON-RPC",
  },
  SOL: {
    name: "Solana Mainnet-beta",
    source: "Solana public RPC",
  },
} satisfies Record<LiveExplorerChain, { name: string; source: string }>;

const DEFAULT_ENDPOINTS = {
  BTC: "https://blockstream.info/api/",
  ETH: "https://ethereum-rpc.publicnode.com/",
  SOL: "https://api.mainnet-beta.solana.com/",
} satisfies Record<LiveExplorerChain, string>;

export class ProviderFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderFailure";
  }
}

export class PublicTransactionNotFound extends Error {
  constructor() {
    super("Public transaction not found");
    this.name = "PublicTransactionNotFound";
  }
}

type JsonRecord = Record<string, unknown>;
type RpcCall = { id: number; method: string; params: unknown[] };
type RpcBatchResult = { result: unknown; error: string | null };

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredRecord(value: unknown, label: string): JsonRecord {
  if (!isRecord(value)) throw new ProviderFailure(`Invalid ${label} response`);
  return value;
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new ProviderFailure(`Invalid ${label} response`);
  }
  return value;
}

function safeInteger(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new ProviderFailure(`Invalid ${label} response`);
  }
  return value;
}

function hexInteger(value: unknown, label: string): number {
  if (typeof value !== "string" || !/^0x[0-9a-f]+$/i.test(value)) {
    throw new ProviderFailure(`Invalid ${label} response`);
  }
  const parsed = Number(BigInt(value));
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new ProviderFailure(`Invalid ${label} response`);
  }
  return parsed;
}

function decimalBaseUnits(value: unknown, label: string): string {
  if (typeof value === "string" && /^\d+$/.test(value)) return value;
  if (typeof value === "string" && /^0x[0-9a-f]+$/i.test(value)) {
    return BigInt(value).toString();
  }
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    return String(value);
  }
  throw new ProviderFailure(`Invalid ${label} response`);
}

function optionalTimestamp(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const seconds = typeof value === "string" && /^0x[0-9a-f]+$/i.test(value)
    ? Number(BigInt(value))
    : value;
  if (typeof seconds !== "number" || !Number.isSafeInteger(seconds) || seconds < 0) return null;
  const timestamp = new Date(seconds * 1000);
  return Number.isNaN(timestamp.getTime()) ? null : timestamp.toISOString();
}

function endpoint(chain: LiveExplorerChain): URL {
  const envKey = { BTC: "BTC_ESPLORA_URL", ETH: "ETH_RPC_URL", SOL: "SOL_RPC_URL" }[chain];
  const configured = process.env[envKey] || DEFAULT_ENDPOINTS[chain];
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new ProviderFailure(`Invalid ${envKey} endpoint URL`);
  }
  const localHttp = url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !localHttp) {
    throw new ProviderFailure(`${envKey} must use HTTPS`);
  }
  url.pathname = `${url.pathname.replace(/\/+$/, "")}/`;
  url.hash = "";
  return url;
}

function endpointPath(base: URL, path: string): URL {
  return new URL(path.replace(/^\/+/, ""), base);
}

async function readJson(url: URL, init?: RequestInit, notFoundIsTransaction = false): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (error) {
    const message = error instanceof Error && error.name === "TimeoutError"
      ? "Provider request timed out"
      : "Provider request failed";
    throw new ProviderFailure(message);
  }
  if (notFoundIsTransaction && response.status === 404) throw new PublicTransactionNotFound();
  if (!response.ok) throw new ProviderFailure(`Provider returned HTTP ${response.status}`);
  try {
    return await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) throw new ProviderFailure("Provider returned invalid JSON");
    throw error;
  }
}

async function rpcCall(url: URL, method: string, params: unknown[]): Promise<unknown> {
  const body = await readJson(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const response = requiredRecord(body, `${method} RPC`);
  if (isRecord(response.error)) {
    const message = typeof response.error.message === "string" ? response.error.message.slice(0, 160) : "RPC error";
    throw new ProviderFailure(`${method} failed: ${message}`);
  }
  if (!("result" in response)) throw new ProviderFailure(`${method} returned no result`);
  return response.result;
}

async function rpcBatch(url: URL, calls: RpcCall[]): Promise<Map<number, RpcBatchResult>> {
  if (calls.length === 0) return new Map();
  const body = await readJson(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(calls.map(({ id, method, params }) => ({
      jsonrpc: "2.0",
      id,
      method,
      params,
    }))),
  });
  if (!Array.isArray(body)) throw new ProviderFailure("RPC batch returned an invalid response");
  const results = new Map<number, RpcBatchResult>();
  for (const item of body) {
    if (!isRecord(item) || typeof item.id !== "number") continue;
    if (isRecord(item.error)) {
      const message = typeof item.error.message === "string" ? item.error.message.slice(0, 160) : "RPC error";
      results.set(item.id, { result: null, error: message });
    } else if ("result" in item) {
      results.set(item.id, { result: item.result, error: null });
    }
  }
  return results;
}

function providerFailureMessage(error: unknown): string {
  return error instanceof ProviderFailure ? error.message : "Unexpected provider response";
}

function logProviderFailure(chain: LiveExplorerChain, error: unknown) {
  console.warn(`[explorer:${chain}] ${providerFailureMessage(error)}`);
}

function unavailableNetwork(chain: LiveExplorerChain, error: unknown): LiveExplorerNetwork {
  logProviderFailure(chain, error);
  const network = NETWORKS[chain];
  return {
    chain,
    name: network.name,
    source: network.source,
    status: "unavailable",
    error: `${network.name} data is temporarily unavailable.`,
    height: null,
    blocks: [],
    transactions: [],
  };
}

function unavailableTransaction(
  chain: LiveExplorerChain,
  id: string,
  blockHeight: number,
  timestamp: string | null,
  status: LiveExplorerTransaction["status"],
): LiveExplorerTransaction {
  return {
    chain,
    id,
    blockHeight,
    timestamp,
    status,
    from: null,
    to: null,
    valueBase: null,
    feeBase: null,
    gasUsedBase: null,
    inputCount: null,
    outputCount: null,
    coinbase: false,
    confirmations: null,
  };
}

async function readBitcoinNetwork(): Promise<LiveExplorerNetwork> {
  const base = endpoint("BTC");
  const blocksValue = await readJson(endpointPath(base, "blocks"));
  if (!Array.isArray(blocksValue) || blocksValue.length === 0) {
    throw new ProviderFailure("Bitcoin returned no recent blocks");
  }
  const sourceBlocks = blocksValue.slice(0, BLOCK_COUNT).map((value) => requiredRecord(value, "Bitcoin block"));
  const latest = sourceBlocks[0];
  const height = safeInteger(latest.height, "Bitcoin height");
  const blocks: LiveExplorerBlock[] = sourceBlocks.map((block) => {
    const blockHeight = safeInteger(block.height, "Bitcoin block height");
    const hash = requiredString(block.id, "Bitcoin block hash");
    if (!/^[0-9a-f]{64}$/i.test(hash)) throw new ProviderFailure("Invalid Bitcoin block hash");
    return {
      chain: "BTC",
      height: blockHeight,
      hash,
      timestamp: optionalTimestamp(block.timestamp),
      transactionCount: safeInteger(block.tx_count, "Bitcoin transaction count"),
    };
  });

  let status: LiveExplorerNetwork["status"] = "online";
  let error: string | null = null;
  let transactions: LiveExplorerTransaction[] = [];
  try {
    const rawTransactions: unknown[] = [];
    for (const block of sourceBlocks) {
      if (rawTransactions.length >= TRANSACTION_COUNT) break;
      const blockHash = requiredString(block.id, "Bitcoin block hash");
      const blockTransactionCount = safeInteger(block.tx_count, "Bitcoin transaction count");
      const remaining = Math.min(TRANSACTION_COUNT - rawTransactions.length, blockTransactionCount);
      const pageOffsets = Array.from({ length: Math.ceil(remaining / 25) }, (_, index) => index * 25);
      const pages = await Promise.all(pageOffsets.map(async (offset) => {
        const path = `block/${encodeURIComponent(blockHash)}/txs${offset === 0 ? "" : `/${offset}`}`;
        const page = await readJson(endpointPath(base, path));
        if (!Array.isArray(page)) throw new ProviderFailure("Bitcoin returned invalid block transactions");
        return page;
      }));
      rawTransactions.push(...pages.flat().slice(0, remaining));
    }
    transactions = rawTransactions.slice(0, TRANSACTION_COUNT).map((value) => {
      const tx = requiredRecord(value, "Bitcoin transaction");
      const id = requiredString(tx.txid, "Bitcoin transaction ID");
      if (!/^[0-9a-f]{64}$/i.test(id)) throw new ProviderFailure("Invalid Bitcoin transaction ID");
      const txStatus = requiredRecord(tx.status, "Bitcoin transaction status");
      if (txStatus.confirmed !== true) throw new ProviderFailure("Blockstream returned an unconfirmed block transaction");
      const blockHeight = safeInteger(txStatus.block_height, "Bitcoin transaction block height");
      if (!Array.isArray(tx.vin) || !Array.isArray(tx.vout)) {
        throw new ProviderFailure("Bitcoin transaction inputs or outputs are invalid");
      }
      const inputs = tx.vin.map((input) => requiredRecord(input, "Bitcoin input"));
      const outputs = tx.vout.map((output) => requiredRecord(output, "Bitcoin output"));
      const valueBase = outputs
        .reduce((total, output) => total + BigInt(safeInteger(output.value, "Bitcoin output value")), 0n)
        .toString();
      return {
        ...unavailableTransaction(
          "BTC",
          id,
          blockHeight,
          optionalTimestamp(txStatus.block_time) ?? optionalTimestamp(latest.timestamp),
          "confirmed",
        ),
        valueBase,
        feeBase: decimalBaseUnits(tx.fee, "Bitcoin fee"),
        inputCount: inputs.filter((input) => input.is_coinbase !== true).length,
        outputCount: outputs.length,
        coinbase: inputs.some((input) => input.is_coinbase === true),
        confirmations: Math.max(1, height - blockHeight + 1),
      };
    });
  } catch (cause) {
    if (!(cause instanceof ProviderFailure)) throw cause;
    logProviderFailure("BTC", cause);
    status = "degraded";
    error = "Recent Bitcoin blocks are available, but transaction details could not be loaded.";
  }

  return {
    chain: "BTC",
    name: NETWORKS.BTC.name,
    source: NETWORKS.BTC.source,
    status,
    error,
    height,
    blocks,
    transactions,
  };
}

function readEthereumBlock(value: unknown): LiveExplorerBlock {
  const block = requiredRecord(value, "Ethereum block");
  const height = hexInteger(block.number, "Ethereum block height");
  const hash = requiredString(block.hash, "Ethereum block hash");
  if (!/^0x[0-9a-f]{64}$/i.test(hash)) throw new ProviderFailure("Invalid Ethereum block hash");
  if (!Array.isArray(block.transactions)) throw new ProviderFailure("Invalid Ethereum block transactions");
  return {
    chain: "ETH",
    height,
    hash,
    timestamp: optionalTimestamp(block.timestamp),
    transactionCount: block.transactions.length,
  };
}

async function readEthereumNetwork(): Promise<LiveExplorerNetwork> {
  const url = endpoint("ETH");
  const latestValue = await rpcCall(url, "eth_getBlockByNumber", ["latest", true]);
  const latestBlock = requiredRecord(latestValue, "Ethereum latest block");
  if (!Array.isArray(latestBlock.transactions)) {
    throw new ProviderFailure("Ethereum returned no transaction list");
  }
  const latestTransactions: unknown[] = latestBlock.transactions;
  const latestTransactionCount = latestTransactions.length;
  const latestHeight = hexInteger(latestBlock.number, "Ethereum block height");
  const latestSummary = readEthereumBlock(latestBlock);
  const blocks = [latestSummary];
  let status: LiveExplorerNetwork["status"] = "online";
  let error: string | null = null;

  const olderCalls = Array.from({ length: BLOCK_COUNT - 1 }, (_, index) => ({
    id: index + 1,
    method: "eth_getBlockByNumber",
    params: [
      `0x${(latestHeight - index - 1).toString(16)}`,
      latestTransactionCount < TRANSACTION_COUNT,
    ],
  })).filter((call) => latestHeight >= call.id);
  const olderTransactions: unknown[] = [];
  try {
    const olderResults = await rpcBatch(url, olderCalls);
    for (const call of olderCalls) {
      const result = olderResults.get(call.id);
      if (!result || result.error || result.result === null) {
        status = "degraded";
        error = "The latest Ethereum block is available, but some previous blocks could not be loaded.";
        if (result?.error) logProviderFailure("ETH", new ProviderFailure(result.error));
        continue;
      }
      blocks.push(readEthereumBlock(result.result));
      if (latestTransactionCount < TRANSACTION_COUNT) {
        const previousBlock = requiredRecord(result.result, "Ethereum previous block");
        if (Array.isArray(previousBlock.transactions)) {
          olderTransactions.push(...previousBlock.transactions);
        }
      }
    }
  } catch (cause) {
    if (!(cause instanceof ProviderFailure)) throw cause;
    logProviderFailure("ETH", cause);
    status = "degraded";
    error = "The latest Ethereum block is available, but previous blocks could not be loaded.";
  }

  const rawTransactions = [
    ...latestTransactions,
    ...olderTransactions,
  ].slice(0, TRANSACTION_COUNT);
  const parsedTransactions = rawTransactions.map((value) => {
    const tx = requiredRecord(value, "Ethereum transaction");
    const id = requiredString(tx.hash, "Ethereum transaction hash");
    if (!/^0x[0-9a-f]{64}$/i.test(id)) throw new ProviderFailure("Invalid Ethereum transaction hash");
    const from = requiredString(tx.from, "Ethereum sender");
    if (!/^0x[0-9a-f]{40}$/i.test(from)) throw new ProviderFailure("Invalid Ethereum sender address");
    const to = tx.to === null ? null : requiredString(tx.to, "Ethereum recipient");
    if (to !== null && !/^0x[0-9a-f]{40}$/i.test(to)) {
      throw new ProviderFailure("Invalid Ethereum recipient address");
    }
    return {
      id,
      from,
      to,
      valueBase: decimalBaseUnits(tx.value, "Ethereum value"),
      gasPriceBase: decimalBaseUnits(tx.gasPrice, "Ethereum gas price"),
      blockHeight: tx.blockNumber === undefined ? latestHeight : hexInteger(tx.blockNumber, "Ethereum transaction block"),
    };
  });

  let receipts = new Map<number, RpcBatchResult>();
  if (parsedTransactions.length > 0) {
    try {
      receipts = await rpcBatch(url, parsedTransactions.map((tx, id) => ({
        id,
        method: "eth_getTransactionReceipt",
        params: [tx.id],
      })));
    } catch (cause) {
      if (!(cause instanceof ProviderFailure)) throw cause;
      logProviderFailure("ETH", cause);
      status = "degraded";
      error = "Ethereum blocks are available, but some transaction status and fee details could not be loaded.";
    }
  }

  const transactions = parsedTransactions.map((tx, index) => {
    const receiptResult = receipts.get(index);
    const receipt = receiptResult?.result;
    if (receiptResult?.error) {
      logProviderFailure("ETH", new ProviderFailure(receiptResult.error));
      status = "degraded";
      error = "Ethereum blocks are available, but some transaction status and fee details could not be loaded.";
    }
    const receiptRecord = isRecord(receipt) ? receipt : null;
    const gasUsedBase = receiptRecord && receiptRecord.gasUsed !== undefined
      ? decimalBaseUnits(receiptRecord.gasUsed, "Ethereum gas used")
      : null;
    if (receiptRecord && gasUsedBase === null) {
      status = "degraded";
      error = "Ethereum blocks are available, but some transaction fee details could not be loaded.";
    }
    const effectiveGasPrice = receiptRecord?.effectiveGasPrice === undefined
      ? tx.gasPriceBase
      : decimalBaseUnits(receiptRecord.effectiveGasPrice, "Ethereum effective gas price");
    const feeBase = gasUsedBase === null ? null : (BigInt(gasUsedBase) * BigInt(effectiveGasPrice)).toString();
    const receiptStatus = receiptRecord?.status;
    const txStatus = receiptStatus === "0x0" ? "failed" : receiptStatus === "0x1" ? "success" : "confirmed";
    return {
      ...unavailableTransaction(
        "ETH",
        tx.id,
        tx.blockHeight,
        latestSummary.timestamp,
        txStatus,
      ),
      from: tx.from,
      to: tx.to,
      valueBase: tx.valueBase,
      feeBase,
      gasUsedBase,
      confirmations: Math.max(1, latestHeight - tx.blockHeight + 1),
    };
  });

  return {
    chain: "ETH",
    name: NETWORKS.ETH.name,
    source: NETWORKS.ETH.source,
    status,
    error,
    height: latestHeight,
    blocks: blocks.sort((a, b) => b.height - a.height),
    transactions,
  };
}

function readSolanaBlock(slot: number, value: unknown): {
  summary: LiveExplorerBlock;
  signatures: string[];
} {
  const block = requiredRecord(value, "Solana block");
  const hash = requiredString(block.blockhash, "Solana block hash");
  if (!Array.isArray(block.signatures)) {
    throw new ProviderFailure("Invalid Solana block signatures");
  }
  const signatures = block.signatures.map((signature) => requiredString(signature, "Solana transaction signature"));
  return {
    summary: {
      chain: "SOL",
      height: slot,
      hash,
      timestamp: optionalTimestamp(block.blockTime),
      transactionCount: block.signatures.length,
    },
    signatures,
  };
}

async function readSolanaNetwork(): Promise<LiveExplorerNetwork> {
  const url = endpoint("SOL");
  const tip = safeInteger(await rpcCall(url, "getSlot", [{ commitment: "finalized" }]), "Solana finalized slot");
  const slotsValue = await rpcCall(url, "getBlocks", [Math.max(0, tip - 20), tip, { commitment: "finalized" }]);
  if (!Array.isArray(slotsValue)) throw new ProviderFailure("Solana returned invalid slots");
  const slots = [...new Set(slotsValue.map((slot) => safeInteger(slot, "Solana slot")))]
    .sort((a, b) => b - a)
    .slice(0, BLOCK_COUNT);
  if (slots.length === 0) throw new ProviderFailure("Solana returned no recent slots");

  let status: LiveExplorerNetwork["status"] = "online";
  let error: string | null = null;
  const blockResults = await Promise.allSettled(slots.map((slot) => rpcCall(url, "getBlock", [
    slot,
    {
      commitment: "finalized",
      transactionDetails: "signatures",
      rewards: false,
      maxSupportedTransactionVersion: 1,
    },
  ])));
  const blocks: LiveExplorerBlock[] = [];
  const latestSignatures: string[] = [];
  for (const [index, result] of blockResults.entries()) {
    if (result.status === "rejected") {
      if (!(result.reason instanceof ProviderFailure)) throw result.reason;
      logProviderFailure("SOL", result.reason);
      status = "degraded";
      error = "Recent Solana slots are available, but some block details could not be loaded.";
      continue;
    }
    if (result.value === null) {
      status = "degraded";
      error = "Recent Solana slots are available, but some block details could not be loaded.";
      continue;
    }
    const parsed = readSolanaBlock(slots[index], result.value);
    blocks.push(parsed.summary);
    if (latestSignatures.length < TRANSACTION_COUNT) {
      latestSignatures.push(...parsed.signatures.slice(0, TRANSACTION_COUNT - latestSignatures.length));
    }
  }
  if (blocks.length === 0) throw new ProviderFailure("Solana returned no readable recent blocks");

  let transactionResults = new Map<number, RpcBatchResult>();
  if (latestSignatures.length > 0) {
    try {
      transactionResults = await rpcBatch(url, latestSignatures.map((signature, id) => ({
        id,
        method: "getTransaction",
        params: [
          signature,
          {
            commitment: "finalized",
            encoding: "json",
            maxSupportedTransactionVersion: 1,
          },
        ],
      })));
    } catch (cause) {
      if (!(cause instanceof ProviderFailure)) throw cause;
      logProviderFailure("SOL", cause);
      status = "degraded";
      error = "Solana signatures are available, but transaction details could not be loaded.";
    }
  }
  const latestBlock = blocks[0];
  const transactions = latestSignatures.map((signature, index) => {
    const result = transactionResults.get(index);
    if (result?.error || !result) {
      if (result?.error) logProviderFailure("SOL", new ProviderFailure(result.error));
      status = "degraded";
      error = "Solana signatures are available, but some transaction details could not be loaded.";
      return unavailableTransaction("SOL", signature, latestBlock.height, latestBlock.timestamp, "finalized");
    }
    if (result.result === null) {
      status = "degraded";
      error = "Solana signatures are available, but some transaction details could not be loaded.";
      return unavailableTransaction("SOL", signature, latestBlock.height, latestBlock.timestamp, "finalized");
    }
    const tx = requiredRecord(result.result, "Solana transaction");
    const meta = isRecord(tx.meta) ? tx.meta : null;
    const feeBase = meta?.fee === undefined ? null : decimalBaseUnits(meta.fee, "Solana transaction fee");
    const txStatus = meta && "err" in meta && meta.err !== null ? "failed" : "finalized";
    return {
      ...unavailableTransaction("SOL", signature, latestBlock.height, optionalTimestamp(tx.blockTime) ?? latestBlock.timestamp, txStatus),
      feeBase,
    };
  });

  return {
    chain: "SOL",
    name: NETWORKS.SOL.name,
    source: NETWORKS.SOL.source,
    status,
    error,
    height: tip,
    blocks: blocks.sort((a, b) => b.height - a.height),
    transactions,
  };
}

function validatePublicTransactionId(chain: LiveExplorerChain, id: string): string {
  const valid = chain === "BTC"
    ? /^[0-9a-f]{64}$/i.test(id)
    : chain === "ETH"
      ? /^0x[0-9a-f]{64}$/i.test(id)
      : /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(id);
  if (!valid) throw new PublicTransactionNotFound();
  return id;
}

function optionalAddress(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

async function readBitcoinTransactionDetail(id: string): Promise<LiveExplorerTransactionDetail> {
  const base = endpoint("BTC");
  const value = await readJson(endpointPath(base, `tx/${encodeURIComponent(id)}`), undefined, true);
  const tx = requiredRecord(value, "Bitcoin transaction");
  const txid = requiredString(tx.txid, "Bitcoin transaction ID");
  if (!/^[0-9a-f]{64}$/i.test(txid)) throw new ProviderFailure("Invalid Bitcoin transaction ID");
  if (!Array.isArray(tx.vin) || !Array.isArray(tx.vout)) {
    throw new ProviderFailure("Bitcoin transaction inputs or outputs are invalid");
  }
  const status = requiredRecord(tx.status, "Bitcoin transaction status");
  const confirmed = status.confirmed === true;
  const blockHeight = confirmed ? safeInteger(status.block_height, "Bitcoin transaction block height") : 0;
  const blockHash = confirmed ? optionalAddress(status.block_hash) : null;
  if (blockHash !== null && !/^[0-9a-f]{64}$/i.test(blockHash)) {
    throw new ProviderFailure("Invalid Bitcoin block hash");
  }
  const inputs = tx.vin.map((input) => {
    const record = requiredRecord(input, "Bitcoin input");
    const prevout = isRecord(record.prevout) ? record.prevout : null;
    return {
      address: optionalAddress(prevout?.scriptpubkey_address),
      valueBase: prevout?.value === undefined ? null : decimalBaseUnits(prevout.value, "Bitcoin input value"),
      coinbase: record.is_coinbase === true,
    };
  });
  const outputs = tx.vout.map((output) => {
    const record = requiredRecord(output, "Bitcoin output");
    return {
      address: optionalAddress(record.scriptpubkey_address),
      valueBase: decimalBaseUnits(record.value, "Bitcoin output value"),
    };
  });
  const totalOutputValue = outputs.reduce((total, output) => total + BigInt(output.valueBase), 0n).toString();
  const timestamp = confirmed ? optionalTimestamp(status.block_time) : null;
  const latestBlocks = await readJson(endpointPath(base, "blocks"));
  if (!Array.isArray(latestBlocks) || latestBlocks.length === 0) {
    throw new ProviderFailure("Bitcoin returned no recent blocks");
  }
  const latestHeight = safeInteger(requiredRecord(latestBlocks[0], "Bitcoin latest block").height, "Bitcoin height");
  const transaction = {
    ...unavailableTransaction("BTC", txid, blockHeight, timestamp, confirmed ? "confirmed" : "pending"),
    from: inputs.find((input) => input.address)?.address ?? null,
    to: outputs[0]?.address ?? null,
    valueBase: totalOutputValue,
    feeBase: decimalBaseUnits(tx.fee, "Bitcoin fee"),
    inputCount: inputs.filter((input) => !input.coinbase).length,
    outputCount: outputs.length,
    coinbase: inputs.some((input) => input.coinbase),
    confirmations: confirmed ? Math.max(1, latestHeight - blockHeight + 1) : null,
  };
  return {
    transaction,
    networkName: NETWORKS.BTC.name,
    source: NETWORKS.BTC.source,
    blockHash,
    details: {
      chain: "BTC",
      inputs,
      outputs,
      size: tx.size === undefined ? null : safeInteger(tx.size, "Bitcoin transaction size"),
      weight: tx.weight === undefined ? null : safeInteger(tx.weight, "Bitcoin transaction weight"),
    },
  };
}

async function readEthereumTransactionDetail(id: string): Promise<LiveExplorerTransactionDetail> {
  const url = endpoint("ETH");
  const txValue = await rpcCall(url, "eth_getTransactionByHash", [id]);
  if (txValue === null) throw new PublicTransactionNotFound();
  const tx = requiredRecord(txValue, "Ethereum transaction");
  const txHash = requiredString(tx.hash, "Ethereum transaction hash");
  if (!/^0x[0-9a-f]{64}$/i.test(txHash)) throw new ProviderFailure("Invalid Ethereum transaction hash");
  const from = requiredString(tx.from, "Ethereum sender");
  if (!/^0x[0-9a-f]{40}$/i.test(from)) throw new ProviderFailure("Invalid Ethereum sender address");
  const to = tx.to === null ? null : requiredString(tx.to, "Ethereum recipient");
  if (to !== null && !/^0x[0-9a-f]{40}$/i.test(to)) {
    throw new ProviderFailure("Invalid Ethereum recipient address");
  }
  const blockHeight = tx.blockNumber === null ? 0 : hexInteger(tx.blockNumber, "Ethereum transaction block");
  const [receiptValue, blockValue, latestValue] = blockHeight === 0
    ? [null, null, null]
    : await Promise.all([
        rpcCall(url, "eth_getTransactionReceipt", [txHash]),
        rpcCall(url, "eth_getBlockByNumber", [tx.blockNumber, false]),
        rpcCall(url, "eth_getBlockByNumber", ["latest", false]),
      ]);
  const receipt = receiptValue === null ? null : requiredRecord(receiptValue, "Ethereum transaction receipt");
  const block = blockValue === null ? null : requiredRecord(blockValue, "Ethereum transaction block");
  const latestBlock = latestValue === null ? null : requiredRecord(latestValue, "Ethereum latest block");
  const blockHash = block ? requiredString(block.hash, "Ethereum block hash") : null;
  if (blockHash !== null && !/^0x[0-9a-f]{64}$/i.test(blockHash)) {
    throw new ProviderFailure("Invalid Ethereum block hash");
  }
  const latestHeight = latestBlock ? hexInteger(latestBlock.number, "Ethereum latest block height") : 0;
  const gasUsedBase = receipt?.gasUsed === undefined ? null : decimalBaseUnits(receipt.gasUsed, "Ethereum gas used");
  const gasPriceBase = decimalBaseUnits(tx.gasPrice, "Ethereum gas price");
  const effectiveGasPrice = receipt?.effectiveGasPrice === undefined
    ? gasPriceBase
    : decimalBaseUnits(receipt.effectiveGasPrice, "Ethereum effective gas price");
  const feeBase = gasUsedBase === null ? null : (BigInt(gasUsedBase) * BigInt(effectiveGasPrice)).toString();
  const receiptStatus = receipt?.status;
  const status: LiveExplorerTransaction["status"] = receiptStatus === "0x0"
    ? "failed"
    : receiptStatus === "0x1"
      ? "success"
      : blockHeight === 0
        ? "pending"
        : "confirmed";
  const timestamp = block ? optionalTimestamp(block.timestamp) : null;
  const transaction = {
    ...unavailableTransaction("ETH", txHash, blockHeight, timestamp, status),
    from,
    to,
    valueBase: decimalBaseUnits(tx.value, "Ethereum value"),
    feeBase,
    gasUsedBase,
    confirmations: blockHeight === 0 ? null : Math.max(1, latestHeight - blockHeight + 1),
  };
  const inputData = requiredString(tx.input, "Ethereum input data");
  return {
    transaction,
    networkName: NETWORKS.ETH.name,
    source: NETWORKS.ETH.source,
    blockHash,
    details: {
      chain: "ETH",
      nonce: decimalBaseUnits(tx.nonce, "Ethereum nonce"),
      gasLimitBase: decimalBaseUnits(tx.gas, "Ethereum gas limit"),
      gasPriceBase,
      inputData: inputData.slice(0, 20_000),
      contractAddress: optionalAddress(receipt?.contractAddress),
      logCount: Array.isArray(receipt?.logs) ? receipt.logs.length : 0,
    },
  };
}

async function readSolanaTransactionDetail(id: string): Promise<LiveExplorerTransactionDetail> {
  const result = await rpcCall(endpoint("SOL"), "getTransaction", [
    id,
    {
      commitment: "finalized",
      encoding: "json",
      maxSupportedTransactionVersion: 1,
    },
  ]);
  if (result === null) throw new PublicTransactionNotFound();
  const tx = requiredRecord(result, "Solana transaction");
  const slot = safeInteger(tx.slot, "Solana transaction slot");
  const transactionData = requiredRecord(tx.transaction, "Solana transaction data");
  const message = requiredRecord(transactionData.message, "Solana transaction message");
  const accountKeysValue = message.accountKeys;
  if (!Array.isArray(accountKeysValue)) throw new ProviderFailure("Invalid Solana account keys");
  const accountKeys = accountKeysValue.map((value) => {
    if (typeof value === "string") return requiredString(value, "Solana account key");
    const record = requiredRecord(value, "Solana account key");
    return requiredString(record.pubkey, "Solana account key");
  });
  const instructions = Array.isArray(message.instructions) ? message.instructions : [];
  const meta = isRecord(tx.meta) ? tx.meta : null;
  const feeBase = meta?.fee === undefined ? null : decimalBaseUnits(meta.fee, "Solana transaction fee");
  const executionError = meta && meta.err !== null && meta.err !== undefined
    ? JSON.stringify(meta.err).slice(0, 500)
    : null;
  const logMessages = Array.isArray(meta?.logMessages) ? meta.logMessages : [];
  const logs = logMessages
    .filter((line): line is string => typeof line === "string")
    .slice(0, 30)
    .map((line) => line.slice(0, 500));
  const signature = requiredString(id, "Solana transaction signature");
  const transaction = {
    ...unavailableTransaction(
      "SOL",
      signature,
      slot,
      optionalTimestamp(tx.blockTime),
      executionError ? "failed" : "finalized",
    ),
    from: accountKeys[0] ?? null,
    feeBase,
  };
  return {
    transaction,
    networkName: NETWORKS.SOL.name,
    source: NETWORKS.SOL.source,
    blockHash: null,
    details: {
      chain: "SOL",
      accountKeys,
      instructionCount: instructions.length,
      logs,
      executionError,
    },
  };
}

export async function getPublicExplorerTransaction(
  chainValue: string,
  idValue: string,
): Promise<LiveExplorerTransactionDetail> {
  const chain = chainValue.toUpperCase();
  if (chain !== "BTC" && chain !== "ETH" && chain !== "SOL") throw new PublicTransactionNotFound();
  const typedChain: LiveExplorerChain = chain;
  const id = validatePublicTransactionId(typedChain, idValue);
  try {
    if (typedChain === "BTC") return await readBitcoinTransactionDetail(id);
    if (typedChain === "ETH") return await readEthereumTransactionDetail(id);
    return await readSolanaTransactionDetail(id);
  } catch (error) {
    if (error instanceof ProviderFailure) logProviderFailure(typedChain, error);
    throw error;
  }
}

async function readNetwork(chain: LiveExplorerChain): Promise<LiveExplorerNetwork> {
  try {
    if (chain === "BTC") return await readBitcoinNetwork();
    if (chain === "ETH") return await readEthereumNetwork();
    return await readSolanaNetwork();
  } catch (error) {
    if (!(error instanceof ProviderFailure)) throw error;
    return unavailableNetwork(chain, error);
  }
}

export async function fetchPublicExplorerSnapshot(): Promise<LiveExplorerSnapshot> {
  const networks = await Promise.all([
    readNetwork("BTC"),
    readNetwork("ETH"),
    readNetwork("SOL"),
  ]);
  return { fetchedAt: new Date().toISOString(), networks };
}

let cachedSnapshot: LiveExplorerSnapshot | null = null;
let cachedUntil = 0;
let inFlightSnapshot: Promise<LiveExplorerSnapshot> | null = null;

export async function getPublicExplorerSnapshot(): Promise<LiveExplorerSnapshot> {
  if (cachedSnapshot && cachedUntil > Date.now()) return cachedSnapshot;
  if (inFlightSnapshot) return inFlightSnapshot;

  const pending = fetchPublicExplorerSnapshot();
  inFlightSnapshot = pending;
  try {
    const snapshot = await pending;
    cachedSnapshot = snapshot;
    cachedUntil = Date.now() + SNAPSHOT_CACHE_MS;
    return snapshot;
  } finally {
    if (inFlightSnapshot === pending) inFlightSnapshot = null;
  }
}
