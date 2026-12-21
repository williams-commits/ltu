import { createHash } from "node:crypto";
import * as bitcoin from "bitcoinjs-lib";
import { Interface, id, toBeHex, zeroPadValue } from "ethers";
import bs58 from "bs58";
import { z } from "zod";
import { ASSET_METADATA } from "@/lib/asset-metadata";
import type { SignedPayload } from "@/lib/ledger";

const BTCOutputSchema = z.object({
  scriptpubkey: z.string(),
  scriptpubkey_asm: z.string(),
  scriptpubkey_type: z.string(),
  scriptpubkey_address: z.string(),
  value: z.number().int().nonnegative(),
});

const BitcoinSchema = z.object({
  format: z.literal("bitcoin-esplora-v1"),
  chain: z.literal("BTC"),
  asset: z.literal("BTC"),
  txid: z.string().regex(/^[0-9a-f]{64}$/),
  version: z.number().int(),
  locktime: z.number().int().nonnegative(),
  fee: z.string().regex(/^\d+$/),
  size: z.number().int().positive(),
  weight: z.number().int().positive(),
  vin: z.array(z.object({
    txid: z.string().regex(/^[0-9a-f]{64}$/),
    vout: z.number().int().nonnegative(),
    prevout: BTCOutputSchema,
    scriptsig: z.string(),
    witness: z.array(z.string()),
    sequence: z.number().int().nonnegative(),
    is_coinbase: z.literal(false),
  })).min(1),
  vout: z.array(BTCOutputSchema).min(1),
});

const EvmLogSchema = z.object({
  address: z.string(),
  topics: z.array(z.string()).length(3),
  data: z.string(),
  logIndex: z.string(),
});

const EvmReceiptSchema = z.object({
  status: z.literal("0x1"),
  gasUsed: z.string().regex(/^0x[0-9a-f]+$/),
  effectiveGasPrice: z.string().regex(/^0x[0-9a-f]+$/),
  logs: z.array(EvmLogSchema),
});

const EvmTransactionFields = z.object({
  format: z.literal("evm-etherscan-v1"),
  chain: z.enum(["ETH", "CRO", "BNB"]),
  asset: z.string(),
  transactionHash: z.string().regex(/^0x[0-9a-f]{64}$/),
  chainId: z.number().int().positive(),
  type: z.literal("0x2"),
  nonce: z.number().int().nonnegative(),
  from: z.string(),
  to: z.string(),
  value: z.string().regex(/^0x[0-9a-f]+$/),
  gas: z.string().regex(/^0x[0-9a-f]+$/),
  gasPrice: z.string().regex(/^0x[0-9a-f]+$/),
  maxFeePerGas: z.string().regex(/^0x[0-9a-f]+$/),
  maxPriorityFeePerGas: z.string().regex(/^0x[0-9a-f]+$/),
  input: z.string().regex(/^0x(?:[0-9a-f]{2})*$/),
  internalFeeBase: z.string().regex(/^\d+$/),
});

const EvmSchema = z.discriminatedUnion("assetKind", [
  EvmTransactionFields.extend({
    assetKind: z.literal("native"),
    tokenStandard: z.never().optional(),
    tokenContract: z.never().optional(),
    receipt: EvmReceiptSchema,
  }),
  EvmTransactionFields.extend({
    assetKind: z.literal("token"),
    tokenStandard: z.enum(["ERC-20", "BEP-20"]),
    tokenContract: z.string().min(1),
    receipt: EvmReceiptSchema.extend({ logs: z.array(EvmLogSchema).min(1) }),
  }),
]);

const SolanaSchema = z.object({
  format: z.literal("solana-json-rpc-v1"),
  chain: z.literal("SOL"),
  asset: z.literal("SOL"),
  signature: z.string().min(64),
  slot: z.number().int().nonnegative().nullable(),
  recentBlockhash: z.string().min(32),
  transactionVersion: z.literal("legacy"),
  feePayer: z.string(),
  accountKeys: z.array(z.string()).min(2),
  instructions: z.array(z.object({
    program: z.string(),
    programId: z.string(),
    parsed: z.object({
      type: z.literal("transfer"),
      info: z.object({
        source: z.string(),
        destination: z.string(),
        lamports: z.string().regex(/^\d+$/),
      }),
    }),
  })).min(1),
  meta: z.object({
    err: z.null(),
    fee: z.string().regex(/^\d+$/),
  }),
});

export const ProtocolTransactionSchema = z.union([
  BitcoinSchema,
  EvmSchema,
  SolanaSchema,
]);

export type ProtocolTransactionData = z.infer<typeof ProtocolTransactionSchema>;

const ERC20 = new Interface(["function transfer(address to, uint256 amount)"]);
const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";
const EVM_CHAIN_IDS = { ETH: 1, CRO: 25, BNB: 56 } as const;
const EVM_GAS_LIMIT = { native: 21_000, token: 65_000 } as const;
const TOKEN_GAS_PRICE_WEI = 20_000_000_000n;

function btcOutput(address: string, value: bigint) {
  const script = bitcoin.address.toOutputScript(address, bitcoin.networks.bitcoin);
  const scriptHex = Buffer.from(script).toString("hex");
  const scriptType = script.length === 22 && script[0] === 0 && script[1] === 20
    ? "v0_p2wpkh"
    : script.length === 34 && script[0] === 0x51
      ? "v1_p2tr"
      : "unknown";
  const safeValue = Number(value);
  if (!Number.isSafeInteger(safeValue)) throw new Error("Bitcoin output amount exceeds the safe integer range");
  return {
    scriptpubkey: scriptHex,
    scriptpubkey_asm: bitcoin.script.toASM(script),
    scriptpubkey_type: scriptType,
    scriptpubkey_address: address,
    value: safeValue,
  };
}

function buildBitcoin(payload: SignedPayload, txid: string): ProtocolTransactionData {
  const inputValue = BigInt(payload.amountBase) + BigInt(payload.feeBase);
  const prevout = btcOutput(payload.from, inputValue);
  const output = btcOutput(payload.to, BigInt(payload.amountBase));
  const previousTxid = createHash("sha256").update(`ult-prevout:${txid}`).digest("hex");
  const baseSize = 10 + 41 + 9 + Math.ceil(output.scriptpubkey.length / 2);
  const weight = baseSize * 4 + 108;
  return ProtocolTransactionSchema.parse({
    format: "bitcoin-esplora-v1",
    chain: "BTC",
    asset: "BTC",
    txid,
    version: 2,
    locktime: 0,
    fee: payload.feeBase,
    size: Math.ceil(weight / 4),
    weight,
    vin: [{
      txid: previousTxid,
      vout: payload.nonce - 1,
      prevout,
      scriptsig: "",
      witness: [],
      sequence: 0xfffffffd,
      is_coinbase: false,
    }],
    vout: [output],
  });
}

function evmQuantity(value: bigint): string {
  return toBeHex(value);
}

function buildEvm(
  payload: SignedPayload,
  txHash: string,
  nonce: number,
): ProtocolTransactionData {
  const assetMetadata = ASSET_METADATA[payload.asset];
  const token = assetMetadata.kind === "token";
  if (
    assetMetadata.kind === "token" &&
    assetMetadata.standard !== "ERC-20" &&
    assetMetadata.standard !== "BEP-20"
  ) {
    throw new Error("EVM transaction metadata requires an EVM token standard");
  }
  const gasLimit = EVM_GAS_LIMIT[token ? "token" : "native"];
  const gasPrice = token
    ? TOKEN_GAS_PRICE_WEI
    : BigInt(payload.feeBase) / BigInt(gasLimit);
  const priorityFee = gasPrice / 10n;
  const transferLog = token
    ? [{
        address: assetMetadata.contractAddress,
        topics: [
          id("Transfer(address,address,uint256)"),
          zeroPadValue(payload.from, 32),
          zeroPadValue(payload.to, 32),
        ],
        data: toBeHex(BigInt(payload.amountBase), 32),
        logIndex: "0x0",
      }]
    : [];
  return ProtocolTransactionSchema.parse({
    format: "evm-etherscan-v1",
    chain: payload.chain,
    asset: payload.asset,
    assetKind: assetMetadata.kind,
    ...(token ? {
      tokenStandard: assetMetadata.standard,
      tokenContract: assetMetadata.contractAddress,
    } : {}),
    transactionHash: txHash,
    chainId: EVM_CHAIN_IDS[payload.chain as keyof typeof EVM_CHAIN_IDS],
    type: "0x2",
    nonce,
    from: payload.from,
    to: token ? assetMetadata.contractAddress : payload.to,
    value: token ? "0x0" : evmQuantity(BigInt(payload.amountBase)),
    gas: evmQuantity(BigInt(gasLimit)),
    gasPrice: evmQuantity(gasPrice),
    maxFeePerGas: evmQuantity(gasPrice * 2n),
    maxPriorityFeePerGas: evmQuantity(priorityFee),
    input: token
      ? ERC20.encodeFunctionData("transfer", [payload.to, BigInt(payload.amountBase)])
      : "0x",
    internalFeeBase: payload.feeBase,
    receipt: {
      status: "0x1",
      gasUsed: evmQuantity(BigInt(gasLimit)),
      effectiveGasPrice: evmQuantity(gasPrice),
      logs: transferLog,
    },
  });
}

function buildSolana(payload: SignedPayload, signature: string): ProtocolTransactionData {
  const recentBlockhash = bs58.encode(
    createHash("sha256").update(`ult-solana-blockhash:${signature}`).digest(),
  );
  return ProtocolTransactionSchema.parse({
    format: "solana-json-rpc-v1",
    chain: "SOL",
    asset: "SOL",
    signature,
    slot: null,
    recentBlockhash,
    transactionVersion: "legacy",
    feePayer: payload.from,
    accountKeys: [payload.from, payload.to, SYSTEM_PROGRAM_ID],
    instructions: [{
      program: "system",
      programId: SYSTEM_PROGRAM_ID,
      parsed: {
        type: "transfer",
        info: {
          source: payload.from,
          destination: payload.to,
          lamports: payload.amountBase,
        },
      },
    }],
    meta: { err: null, fee: payload.feeBase },
  });
}

export function createProtocolTransactionData(
  payload: SignedPayload,
  simHash: string,
  evmNonce: number,
): ProtocolTransactionData {
  const assetMetadata = ASSET_METADATA[payload.asset];
  if (assetMetadata.chain !== payload.chain) throw new Error("Asset metadata does not match the transaction chain");

  if (payload.chain === "BTC") return buildBitcoin(payload, simHash);
  if (payload.chain === "SOL" && assetMetadata.kind === "native") return buildSolana(payload, simHash);
  if (payload.chain === "ETH" || payload.chain === "CRO" || payload.chain === "BNB") {
    return buildEvm(payload, simHash, evmNonce);
  }
  throw new Error(`Protocol transaction metadata is unavailable for ${payload.chain}`);
}

export function createOptionalProtocolTransactionData(
  payload: SignedPayload,
  simHash: string,
  evmNonce: number,
): ProtocolTransactionData | null {
  if (
    !["BTC", "SOL", "ETH", "CRO", "BNB"].includes(payload.chain) ||
    (payload.chain === "SOL" && ASSET_METADATA[payload.asset].kind !== "native")
  ) {
    return null;
  }
  return createProtocolTransactionData(payload, simHash, evmNonce);
}

export function parseProtocolTransactionData(value: unknown): ProtocolTransactionData | null {
  const result = ProtocolTransactionSchema.safeParse(value);
  return result.success ? result.data : null;
}

