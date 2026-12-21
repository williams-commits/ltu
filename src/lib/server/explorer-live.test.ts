import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchPublicExplorerSnapshot,
  getPublicExplorerTransaction,
  PublicTransactionNotFound,
} from "./explorer-live";

const btcHash = "a".repeat(64);
const btcTxId = "b".repeat(64);
const ethHash = `0x${"c".repeat(64)}`;
const ethTxHash = `0x${"d".repeat(64)}`;
const ethAddress = `0x${"e".repeat(40)}`;
const btcPreviousHash = "f".repeat(64);
const solSignature = "5".repeat(88);
const base58Alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const timestamp = 1_700_000_000;
const solSignatures = Array.from({ length: 60 }, (_, index) =>
  index === 0
    ? solSignature
    : `${base58Alphabet[Math.floor(index / base58Alphabet.length)]}${base58Alphabet[index % base58Alphabet.length]}${"5".repeat(86)}`,
);
const btcTransactions = Array.from({ length: 80 }, (_, index) => ({
  txid: index === 0 ? btcTxId : index.toString(16).padStart(64, "0"),
  status: {
    confirmed: true,
    block_height: index < 40 ? 900_000 : 899_999,
    block_time: index < 40 ? timestamp : timestamp - 600,
  },
  vin: [{ is_coinbase: index === 0 }],
  vout: [{ value: 50_000_000 }],
  fee: 0,
}));

function jsonResponse(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function rpcResult(id: number, result: unknown) {
  return { jsonrpc: "2.0", id, result };
}

function makeFetch(options: {
  btcFailure?: boolean;
  btcMalformed?: boolean;
  ethTransactionCount?: number;
  solLatestSignatureCount?: number;
} = {}) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (url.hostname === "blockstream.info") {
      if (options.btcFailure) return jsonResponse({ error: "unavailable" }, 503);
      if (url.pathname.endsWith("/blocks")) {
        return jsonResponse(options.btcMalformed ? { blocks: [] } : [
          { id: btcHash, height: 900_000, timestamp, tx_count: 40 },
          { id: btcPreviousHash, height: 899_999, timestamp: timestamp - 600, tx_count: 40 },
        ]);
      }
      const txPageMatch = url.pathname.match(/\/txs(?:\/(\d+))?$/);
      if (txPageMatch) {
        const start = Number(txPageMatch[1] ?? "0");
        const blockStart = url.pathname.includes(btcPreviousHash) ? 40 : 0;
        return jsonResponse(btcTransactions.slice(blockStart + start, blockStart + start + 25));
      }
    }

    if (url.hostname === "ethereum-rpc.publicnode.com") {
      const request = JSON.parse(String(init?.body)) as
        | { id: number; method: string; params: unknown[] }
        | { id: number; method: string; params: unknown[] }[];
      if (Array.isArray(request)) {
        if (request.some((call) => call.method === "eth_getTransactionReceipt")) {
          return jsonResponse(request.map((call) => rpcResult(call.id, {
            status: "0x1",
            gasUsed: "0x5208",
            effectiveGasPrice: "0x2",
          })));
        }
        return jsonResponse(request.map((call, index) => rpcResult(call.id, {
          number: call.params[0],
          hash: `0x${(index + 1).toString(16).padStart(64, "0")}`,
          timestamp: `0x${timestamp.toString(16)}`,
          transactions: call.params[1]
            ? Array.from({ length: 30 }, (_, transactionIndex) => ({
                hash: `0x${(100 + index * 30 + transactionIndex).toString(16).padStart(64, "0")}`,
                from: ethAddress,
                to: ethAddress,
                value: "0x0",
                gasPrice: "0x2",
                blockNumber: call.params[0],
              }))
            : [],
        })));
      }
      return jsonResponse(rpcResult(request.id, {
        number: "0x0dbba0",
        hash: ethHash,
        timestamp: `0x${timestamp.toString(16)}`,
        transactions: Array.from({ length: options.ethTransactionCount ?? 60 }, (_, index) => ({
          hash: index === 0 ? ethTxHash : `0x${index.toString(16).padStart(64, "0")}`,
          from: ethAddress,
          to: ethAddress,
          value: "0x0",
          gasPrice: "0x2",
          blockNumber: "0x0dbba0",
        })),
      }));
    }

    if (url.hostname === "api.mainnet-beta.solana.com") {
      const request = JSON.parse(String(init?.body)) as
        | { id: number; method: string; params: unknown[] }
        | { id: number; method: string; params: unknown[] }[];
      if (Array.isArray(request)) {
        return jsonResponse(request.map((call) => rpcResult(call.id, {
          slot: 350_000_000,
          blockTime: timestamp,
          meta: { fee: 5_000, err: null },
        })));
      }
      if (request.method === "getSlot") return jsonResponse(rpcResult(request.id, 350_000_000));
      if (request.method === "getBlocks") return jsonResponse(rpcResult(request.id, [350_000_000, 349_999_999]));
      if (request.method === "getBlock") {
        const latestSignatures = solSignatures.slice(0, options.solLatestSignatureCount ?? 60);
        const signatures = String(request.params[0]) === "350000000"
          ? latestSignatures
          : solSignatures.slice(latestSignatures.length);
        return jsonResponse(rpcResult(request.id, {
          blockhash: `solana-block-${String(request.params[0])}`,
          blockTime: timestamp,
          signatures,
        }));
      }
    }
    throw new Error(`Unexpected provider request: ${url.toString()}`);
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("public explorer provider", () => {
  it("parses recent Bitcoin, Ethereum, and Solana mainnet records", async () => {
    vi.stubEnv("BTC_ESPLORA_URL", "");
    vi.stubEnv("ETH_RPC_URL", "");
    vi.stubEnv("SOL_RPC_URL", "");
    vi.stubGlobal("fetch", makeFetch());

    const snapshot = await fetchPublicExplorerSnapshot();
    const bitcoin = snapshot.networks.find((network) => network.chain === "BTC");
    const ethereum = snapshot.networks.find((network) => network.chain === "ETH");
    const solana = snapshot.networks.find((network) => network.chain === "SOL");

    expect(bitcoin).toMatchObject({
      status: "online",
      height: 900_000,
      blocks: [
        { hash: btcHash, transactionCount: 40 },
        { hash: btcPreviousHash, transactionCount: 40 },
      ],
    });
    expect(bitcoin?.transactions[0]).toMatchObject({
      id: btcTxId,
      valueBase: "50000000",
      feeBase: "0",
      coinbase: true,
    });
    expect(bitcoin?.transactions).toHaveLength(60);
    expect(bitcoin?.transactions[40].blockHeight).toBe(899_999);
    expect(ethereum).toMatchObject({
      status: "online",
      height: 900_000,
    });
    expect(ethereum?.transactions[0]).toMatchObject({
      id: ethTxHash,
      from: ethAddress,
      valueBase: "0",
      feeBase: "42000",
      gasUsedBase: "21000",
      status: "success",
    });
    expect(ethereum?.transactions).toHaveLength(60);
    expect(solana).toMatchObject({
      status: "online",
      height: 350_000_000,
    });
    expect(solana?.transactions[0]).toMatchObject({
      id: solSignature,
      feeBase: "5000",
      status: "finalized",
    });
    expect(solana?.transactions).toHaveLength(60);
    expect(solana?.blocks[0].height).toBe(350_000_000);
    expect(snapshot.fetchedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("fills Ethereum and Solana to 60 records from preceding blocks or slots", async () => {
    vi.stubEnv("BTC_ESPLORA_URL", "");
    vi.stubEnv("ETH_RPC_URL", "");
    vi.stubEnv("SOL_RPC_URL", "");
    vi.stubGlobal("fetch", makeFetch({ ethTransactionCount: 40, solLatestSignatureCount: 40 }));

    const snapshot = await fetchPublicExplorerSnapshot();
    const ethereum = snapshot.networks.find((network) => network.chain === "ETH");
    const solana = snapshot.networks.find((network) => network.chain === "SOL");

    expect(ethereum?.transactions).toHaveLength(60);
    expect(ethereum?.transactions[40].id).toBe(`0x${(100).toString(16).padStart(64, "0")}`);
    expect(solana?.transactions).toHaveLength(60);
    expect(solana?.transactions[40].id).toBe(solSignatures[40]);
  });

  it("isolates a public provider outage to its network", async () => {
    vi.stubEnv("BTC_ESPLORA_URL", "");
    vi.stubEnv("ETH_RPC_URL", "");
    vi.stubEnv("SOL_RPC_URL", "");
    vi.stubGlobal("fetch", makeFetch({ btcFailure: true }));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const snapshot = await fetchPublicExplorerSnapshot();

    expect(snapshot.networks.find((network) => network.chain === "BTC")).toMatchObject({
      status: "unavailable",
      height: null,
      transactions: [],
    });
    expect(snapshot.networks.find((network) => network.chain === "ETH")?.status).toBe("online");
    expect(snapshot.networks.find((network) => network.chain === "SOL")?.status).toBe("online");
  });

  it("marks malformed provider responses unavailable without fabricating records", async () => {
    vi.stubEnv("BTC_ESPLORA_URL", "");
    vi.stubEnv("ETH_RPC_URL", "");
    vi.stubEnv("SOL_RPC_URL", "");
    vi.stubGlobal("fetch", makeFetch({ btcMalformed: true }));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const snapshot = await fetchPublicExplorerSnapshot();
    const bitcoin = snapshot.networks.find((network) => network.chain === "BTC");

    expect(bitcoin).toMatchObject({
      status: "unavailable",
      height: null,
      blocks: [],
      transactions: [],
    });
    expect(snapshot.networks.find((network) => network.chain === "ETH")?.status).toBe("online");
    expect(snapshot.networks.find((network) => network.chain === "SOL")?.status).toBe("online");
  });

  it("loads Bitcoin transaction inputs, outputs, fee, block, and confirmations", async () => {
    const id = "a".repeat(64);
    vi.stubEnv("BTC_ESPLORA_URL", "");
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      if (url.pathname.endsWith(`/tx/${id}`)) {
        return jsonResponse({
          txid: id,
          status: { confirmed: true, block_height: 900_000, block_hash: btcHash, block_time: timestamp },
          vin: [{ prevout: { scriptpubkey_address: "bc1qsender", value: 60_000 } }],
          vout: [{ scriptpubkey_address: "bc1qrecipient", value: 50_000 }],
          fee: 10_000,
          size: 200,
          weight: 800,
        });
      }
      if (url.pathname.endsWith("/blocks")) return jsonResponse([{ height: 900_002 }]);
      throw new Error(`Unexpected request: ${url.pathname}`);
    }));

    const detail = await getPublicExplorerTransaction("BTC", id);

    expect(detail).toMatchObject({
      transaction: {
        id,
        from: "bc1qsender",
        to: "bc1qrecipient",
        valueBase: "50000",
        feeBase: "10000",
        confirmations: 3,
      },
      blockHash: btcHash,
      details: {
        chain: "BTC",
        inputs: [{ address: "bc1qsender", valueBase: "60000" }],
        outputs: [{ address: "bc1qrecipient", valueBase: "50000" }],
        size: 200,
        weight: 800,
      },
    });
  });

  it("loads Ethereum receipt, block, gas, and execution details", async () => {
    vi.stubEnv("ETH_RPC_URL", "");
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body)) as { id: number; method: string; params: unknown[] };
      if (request.method === "eth_getTransactionByHash") {
        return jsonResponse(rpcResult(request.id, {
          hash: ethTxHash,
          from: ethAddress,
          to: ethAddress,
          value: "0x0",
          blockNumber: "0x64",
          gasPrice: "0x2",
          gas: "0x5208",
          nonce: "0x2",
          input: "0xabcdef",
        }));
      }
      if (request.method === "eth_getTransactionReceipt") {
        return jsonResponse(rpcResult(request.id, {
          status: "0x1",
          gasUsed: "0x5208",
          effectiveGasPrice: "0x2",
          contractAddress: null,
          logs: [{}],
          blockHash: ethHash,
        }));
      }
      if (request.method === "eth_getBlockByNumber") {
        const latest = request.params[0] === "latest";
        return jsonResponse(rpcResult(request.id, {
          number: latest ? "0x68" : "0x64",
          hash: ethHash,
          timestamp: `0x${timestamp.toString(16)}`,
          transactions: [],
        }));
      }
      throw new Error(`Unexpected request: ${request.method}`);
    }));

    const detail = await getPublicExplorerTransaction("ETH", ethTxHash);

    expect(detail).toMatchObject({
      transaction: {
        id: ethTxHash,
        status: "success",
        blockHeight: 100,
        feeBase: "42000",
        gasUsedBase: "21000",
        confirmations: 5,
      },
      blockHash: ethHash,
      details: {
        chain: "ETH",
        nonce: "2",
        gasLimitBase: "21000",
        gasPriceBase: "2",
        inputData: "0xabcdef",
        logCount: 1,
      },
    });
  });

  it("loads Solana signature execution details and rejects invalid identifiers", async () => {
    vi.stubEnv("SOL_RPC_URL", "");
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body)) as { id: number; method: string };
      if (request.method !== "getTransaction") throw new Error(`Unexpected request: ${request.method}`);
      return jsonResponse(rpcResult(request.id, {
        slot: 350_000_000,
        blockTime: timestamp,
        transaction: {
          message: {
            accountKeys: ["SolanaFeePayer", "SolanaProgram"],
            instructions: [{}],
          },
        },
        meta: {
          fee: 5_000,
          err: null,
          logMessages: ["Program log: verified"],
        },
      }));
    }));

    const detail = await getPublicExplorerTransaction("SOL", solSignature);

    expect(detail).toMatchObject({
      transaction: {
        id: solSignature,
        status: "finalized",
        blockHeight: 350_000_000,
        from: "SolanaFeePayer",
        feeBase: "5000",
      },
      details: {
        chain: "SOL",
        accountKeys: ["SolanaFeePayer", "SolanaProgram"],
        instructionCount: 1,
        logs: ["Program log: verified"],
        executionError: null,
      },
    });
    await expect(getPublicExplorerTransaction("ETH", "not-a-hash")).rejects.toBeInstanceOf(PublicTransactionNotFound);
  });
});
