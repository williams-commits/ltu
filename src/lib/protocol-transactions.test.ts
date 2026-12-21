import { describe, expect, it } from "vitest";
import bs58 from "bs58";
import { deriveWallet } from "@/lib/crypto/derivation";
import type { SignedPayload } from "@/lib/ledger";
import { ASSET_METADATA, getAssetsForChain } from "@/lib/asset-metadata";
import {
  createOptionalProtocolTransactionData,
  createProtocolTransactionData,
  parseProtocolTransactionData,
} from "@/lib/protocol-transactions";

const firstMnemonic = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const secondMnemonic = "legal winner thank year wave sausage worth useful legal winner thank yellow";

describe("protocol-shaped internal transaction metadata", () => {
  it("uses Bitcoin UTXO inputs, output scripts, and fee values", async () => {
    const [sender, recipient] = await Promise.all([
      deriveWallet(firstMnemonic),
      deriveWallet(secondMnemonic),
    ]);
    const payload: SignedPayload = {
      network: "ult-demo-1",
      chain: "BTC",
      from: sender.btc.address,
      to: recipient.btc.address,
      asset: "BTC",
      amountBase: "100000",
      feeBase: "2000",
      nonce: 1,
      ts: "2026-12-18T00:00:00.000Z",
    };

    const data = createProtocolTransactionData(payload, "a".repeat(64), 0);
    expect(data.format).toBe("bitcoin-esplora-v1");
    if (data.format !== "bitcoin-esplora-v1") throw new Error("Expected Bitcoin transaction data");
    expect(data.vin[0].prevout.value).toBe(102000);
    expect(data.vout[0].value).toBe(100000);
    expect(data.vout[0].scriptpubkey_type).toBe("v0_p2wpkh");
    expect(data.fee).toBe("2000");
    expect(parseProtocolTransactionData(data)).toEqual(data);
  });

  it("uses EVM native and ERC-20 transaction forms with chain-wide nonce data", async () => {
    const [sender, recipient] = await Promise.all([
      deriveWallet(firstMnemonic),
      deriveWallet(secondMnemonic),
    ]);
    const nativePayload: SignedPayload = {
      network: "ult-demo-1",
      chain: "ETH",
      from: sender.eth.address,
      to: recipient.eth.address,
      asset: "ETH",
      amountBase: "1000000000000000000",
      feeBase: "210000000000000",
      nonce: 1,
      ts: "2026-12-18T00:00:00.000Z",
    };
    const tokenPayload: SignedPayload = {
      ...nativePayload,
      asset: "USDC",
      amountBase: "2500000",
      feeBase: "500000",
    };
    const cronosPayload: SignedPayload = {
      ...nativePayload,
      chain: "CRO",
      asset: "CRO",
      feeBase: "10000000000000000",
    };
    const usdtEthPayload: SignedPayload = {
      ...nativePayload,
      asset: "USDT_ETH",
      amountBase: "2500000",
      feeBase: "0",
    };
    const usdtBnbPayload: SignedPayload = {
      ...nativePayload,
      chain: "BNB",
      asset: "USDT_BNB",
      amountBase: "2500000000000000000",
      feeBase: "0",
    };

    const native = createProtocolTransactionData(nativePayload, `0x${"b".repeat(64)}`, 4);
    const token = createProtocolTransactionData(tokenPayload, `0x${"c".repeat(64)}`, 5);
    const cronos = createProtocolTransactionData(cronosPayload, `0x${"d".repeat(64)}`, 2);
    const usdtEth = createProtocolTransactionData(usdtEthPayload, `0x${"e".repeat(64)}`, 6);
    const usdtBnb = createProtocolTransactionData(usdtBnbPayload, `0x${"f".repeat(64)}`, 7);
    expect(native.format).toBe("evm-etherscan-v1");
    expect(token.format).toBe("evm-etherscan-v1");
    expect(cronos.format).toBe("evm-etherscan-v1");
    if (
      native.format !== "evm-etherscan-v1" ||
      token.format !== "evm-etherscan-v1" ||
      cronos.format !== "evm-etherscan-v1" ||
      usdtEth.format !== "evm-etherscan-v1" ||
      usdtBnb.format !== "evm-etherscan-v1"
    ) {
      throw new Error("Expected EVM transaction data");
    }

    expect(native.nonce).toBe(4);
    expect(native.chainId).toBe(1);
    expect(native.to).toBe(recipient.eth.address);
    expect(native.value).not.toBe("0x0");
    expect(token.nonce).toBe(5);
    expect(token.assetKind).toBe("token");
    expect(token.to).toBe(ASSET_METADATA.USDC.kind === "token" ? ASSET_METADATA.USDC.contractAddress : "");
    expect(token.value).toBe("0x0");
    expect(token.receipt.logs).toHaveLength(1);
    expect(token.receipt.logs[0].topics).toHaveLength(3);
    expect(token.input).toMatch(/^0xa9059cbb/);
    expect(parseProtocolTransactionData({ ...token, tokenContract: undefined })).toBeNull();
    expect(cronos.chainId).toBe(25);
    expect(cronos.chain).toBe("CRO");
    expect(usdtEth.tokenContract).toBe(ASSET_METADATA.USDT_ETH.kind === "token" ? ASSET_METADATA.USDT_ETH.contractAddress : "");
    expect(usdtEth.tokenStandard).toBe("ERC-20");
    expect(usdtBnb.chainId).toBe(56);
    expect(usdtBnb.tokenContract).toBe(ASSET_METADATA.USDT_BNB.kind === "token" ? ASSET_METADATA.USDT_BNB.contractAddress : "");
    expect(usdtBnb.tokenStandard).toBe("BEP-20");
    expect(getAssetsForChain("ETH")).toEqual([
      "ETH", "USDC", "USDT_ETH", "LINK", "UNI", "WLFI", "PAXG", "XAUT", "ONDO",
      "AAVE", "MKR", "COMP", "CRV", "ONEINCH", "PEPE",
    ]);
    expect(getAssetsForChain("BNB")).toEqual(["BNB", "USDT_BNB"]);
    expect(parseProtocolTransactionData({ ...token, nonce: -1 })).toBeNull();
  });

  it("uses Solana account, instruction, recent-blockhash, and fee fields", async () => {
    const [sender, recipient] = await Promise.all([
      deriveWallet(firstMnemonic),
      deriveWallet(secondMnemonic),
    ]);
    const payload: SignedPayload = {
      network: "ult-demo-1",
      chain: "SOL",
      from: sender.sol.address,
      to: recipient.sol.address,
      asset: "SOL",
      amountBase: "1000000000",
      feeBase: "5000000",
      nonce: 1,
      ts: "2026-12-18T00:00:00.000Z",
    };

    const signature = bs58.encode(Buffer.alloc(64, 7));
    const data = createProtocolTransactionData(payload, signature, 0);
    expect(data.format).toBe("solana-json-rpc-v1");
    if (data.format !== "solana-json-rpc-v1") throw new Error("Expected Solana transaction data");
    expect(data.accountKeys).toContain(sender.sol.address);
    expect(data.instructions[0].parsed.info.lamports).toBe("1000000000");
    expect(data.meta.fee).toBe("5000000");
    expect(bs58.decode(data.recentBlockhash)).toHaveLength(32);
    expect(data.slot).toBeNull();
  });

  it.each(["USDT_SOL", "PUMP"] as const)("does not claim %s SPL transfers have native SOL transaction metadata", (asset) => {
    const payload: SignedPayload = {
      network: "ult-demo-1",
      chain: "SOL",
      from: "11111111111111111111111111111111",
      to: "11111111111111111111111111111111",
      asset,
      amountBase: "1000000",
      feeBase: "0",
      nonce: 1,
      ts: "2026-12-20T00:00:00.000Z",
    };
    expect(createOptionalProtocolTransactionData(payload, "signature", 0)).toBeNull();
    expect(ASSET_METADATA[asset]).toMatchObject({
      chain: "SOL",
      kind: "token",
      standard: "SPL",
      decimals: 6,
    });
  });

  it("retains the configured USDT Solana mint metadata", () => {
    expect(ASSET_METADATA.USDT_SOL).toMatchObject({
      chain: "SOL",
      symbol: "USDT",
      standard: "SPL",
      decimals: 6,
    });
  });

  it("rejects mismatched asset and chain metadata", () => {
    const payload: SignedPayload = {
      network: "ult-demo-1",
      chain: "ETH",
      from: "0x0000000000000000000000000000000000000001",
      to: "0x0000000000000000000000000000000000000002",
      asset: "BTC",
      amountBase: "1",
      feeBase: "1",
      nonce: 1,
      ts: "2026-12-18T00:00:00.000Z",
    };
    expect(() => createProtocolTransactionData(payload, `0x${"d".repeat(64)}`, 0))
      .toThrow("Asset metadata does not match the transaction chain");
  });
});
