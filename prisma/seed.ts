import "dotenv/config";
import { PrismaClient, Asset, Chain } from "@prisma/client";
import { deriveWallet } from "../src/lib/crypto/derivation";
import { DRIPS, ASSET_DECIMALS } from "../src/lib/constants";
import { getAdminMnemonic, getSupportMnemonic } from "../src/lib/platform";
import { simulatedTransactionHash } from "../src/lib/ledger";
import { EARN_POOL_CONFIG } from "../src/lib/earn-engine";

const prisma = new PrismaClient();

const SUPPLY_UNITS: Record<Asset, bigint> = {
  ETH: BigInt("10000000000000000000000000000000"),
  BTC: BigInt("10000000000000000000000000000000"),
  SOL: BigInt("10000000000000000000000000000000"),
  CRO: BigInt("10000000000000000000000000000000"),
  USDC: BigInt("10000000000000000000000000000000"),
  BNB: 2_000n,
  USDT_ETH: 1_000_000n,
  USDT_SOL: 1_000_000n,
  USDT_BNB: 1_000_000n,
  TRX: 3_000_000n,
  USDT_TRON: 1_000_000n,
  DOGE: 7_000_000n,
  LTC: 12_500n,
  XRP: 500_000n,
  LINK: 75_000n,
  UNI: 200_000n,
  PUMP: 250_000_000n,
  WLFI: 5_500_000n,
  PAXG: 230n,
  XAUT: 230n,
  ONDO: 1_250_000n,
  AAVE: 5_000n,
  MKR: 550n,
  COMP: 20_000n,
  CRV: 2_000_000n,
  ONEINCH: 5_000_000n,
  PEPE: 100_000_000_000n,
};

function units(asset: Asset, amount: bigint): string {
  return (amount * BigInt(10) ** BigInt(ASSET_DECIMALS[asset])).toString();
}

async function main() {
  const adminMnemonic = getAdminMnemonic();
  if (!process.env.ADMIN_MNEMONIC) {
    console.warn("\n[ULT DEMO] Generated ADMIN_MNEMONIC (save it for demo admin login):");
    console.warn(adminMnemonic);
  }
  const admin = await deriveWallet(adminMnemonic);

  await prisma.user.upsert({
    where: { walletId: admin.walletId },
    update: { role: "ADMIN" },
    create: { walletId: admin.walletId, role: "ADMIN" },
  });

  for (const wallet of [
    { chain: "ETH" as Chain, address: admin.eth.address, path: admin.eth.path, publicKey: admin.eth.publicKey },
    { chain: "BTC" as Chain, address: admin.btc.address, path: admin.btc.path, publicKey: admin.btc.publicKey },
    { chain: "SOL" as Chain, address: admin.sol.address, path: admin.sol.path, publicKey: admin.sol.publicKey },
    { chain: "TRON" as Chain, address: admin.trx.address, path: admin.trx.path, publicKey: admin.trx.publicKey },
    { chain: "DOGE" as Chain, address: admin.doge.address, path: admin.doge.path, publicKey: admin.doge.publicKey },
    { chain: "LTC" as Chain, address: admin.ltc.address, path: admin.ltc.path, publicKey: admin.ltc.publicKey },
    { chain: "XRP" as Chain, address: admin.xrp.address, path: admin.xrp.path, publicKey: admin.xrp.publicKey },
  ]) {
    await prisma.wallet.upsert({
      where: { address: wallet.address },
      update: { walletId: admin.walletId, chain: wallet.chain, derivationPath: wallet.path, publicKey: wallet.publicKey },
      create: { walletId: admin.walletId, chain: wallet.chain, address: wallet.address, derivationPath: wallet.path, publicKey: wallet.publicKey },
    });
  }

  const supportMnemonic = getSupportMnemonic();
  if (!process.env.SUPPORT_MNEMONIC) {
    console.warn("\n[ULT DEMO] Generated SUPPORT_MNEMONIC (save it for support-agent login):");
    console.warn(supportMnemonic);
  }
  const support = await deriveWallet(supportMnemonic);
  await prisma.user.upsert({
    where: { walletId: support.walletId },
    update: { role: "SUPPORT" },
    create: { walletId: support.walletId, role: "SUPPORT" },
  });
  for (const wallet of [
    { chain: "ETH" as Chain, address: support.eth.address, path: support.eth.path, publicKey: support.eth.publicKey },
    { chain: "BTC" as Chain, address: support.btc.address, path: support.btc.path, publicKey: support.btc.publicKey },
    { chain: "SOL" as Chain, address: support.sol.address, path: support.sol.path, publicKey: support.sol.publicKey },
    { chain: "TRON" as Chain, address: support.trx.address, path: support.trx.path, publicKey: support.trx.publicKey },
    { chain: "DOGE" as Chain, address: support.doge.address, path: support.doge.path, publicKey: support.doge.publicKey },
    { chain: "LTC" as Chain, address: support.ltc.address, path: support.ltc.path, publicKey: support.ltc.publicKey },
    { chain: "XRP" as Chain, address: support.xrp.address, path: support.xrp.path, publicKey: support.xrp.publicKey },
  ]) {
    await prisma.wallet.upsert({
      where: { address: wallet.address },
      update: { walletId: support.walletId, chain: wallet.chain, derivationPath: wallet.path, publicKey: wallet.publicKey },
      create: { walletId: support.walletId, chain: wallet.chain, address: wallet.address, derivationPath: wallet.path, publicKey: wallet.publicKey },
    });
  }

  for (const asset of Object.keys(ASSET_DECIMALS) as Asset[]) {
    await prisma.faucetConfig.upsert({
      where: { asset },
      update: {},
      create: { asset, dripBase: DRIPS[asset], cooldownSec: 86400 },
    });

    const faucet = await prisma.account.findFirst({ where: { kind: "FAUCET_TREASURY", asset } }) ??
      await prisma.account.create({ data: { kind: "FAUCET_TREASURY", asset } });
    const adminTreasury = await prisma.account.findFirst({ where: { kind: "ADMIN_TREASURY", asset } }) ??
      await prisma.account.create({ data: { kind: "ADMIN_TREASURY", asset } });
    const genesis = await prisma.account.findFirst({ where: { kind: "GENESIS_SUPPLY", asset } }) ??
      await prisma.account.create({ data: { kind: "GENESIS_SUPPLY", asset } });
    const feeCollector = await prisma.account.findFirst({ where: { kind: "FEE_COLLECTOR", asset } });
    if (!feeCollector) await prisma.account.create({ data: { kind: "FEE_COLLECTOR", asset } });

    if (SUPPLY_UNITS[asset] === 0n) continue;

    const faucetPercentage = DRIPS[asset] === "0" ? 0n : 30n;
    const faucetSupply = units(asset, SUPPLY_UNITS[asset] * faucetPercentage / BigInt(100));
    const adminSupply = units(asset, SUPPLY_UNITS[asset] - SUPPLY_UNITS[asset] * faucetPercentage / BigInt(100));
    const genesisPayload = JSON.stringify({ network: "ult-demo-1", genesis: true, asset });
    const genesisSignature = "sim_genesis";
    const genesisHash = simulatedTransactionHash(asset, genesisPayload, genesisSignature);
    const existing = await prisma.transaction.findUnique({ where: { idempotencyKey: `genesis-${asset}` } });
    if (!existing) {
      const tx = await prisma.transaction.create({
        data: {
          simHash: genesisHash,
          type: "FAUCET",
          from: "GENESIS",
          to: "TREASURY",
          asset,
          amountBase: (BigInt(faucetSupply) + BigInt(adminSupply)).toString(),
          feeBase: "0",
          nonce: 0,
          status: "CONFIRMED",
          signedPayload: genesisPayload,
          signature: genesisSignature,
          idempotencyKey: `genesis-${asset}`,
          confirmations: 1,
          ts: new Date(),
        },
      });
      await prisma.journalEntry.createMany({
        data: [
          { txId: tx.id, accountId: genesis.id, amountBase: `-${(BigInt(faucetSupply) + BigInt(adminSupply)).toString()}`, asset },
          { txId: tx.id, accountId: faucet.id, amountBase: faucetSupply, asset },
          { txId: tx.id, accountId: adminTreasury.id, amountBase: adminSupply, asset },
        ],
      });
    } else {
      const genesisEntry = await prisma.journalEntry.findFirst({
        where: { txId: existing.id, accountId: genesis.id, asset },
      });
      if (!genesisEntry) {
        const total = (BigInt(faucetSupply) + BigInt(adminSupply)).toString();
        await prisma.journalEntry.create({
          data: { txId: existing.id, accountId: genesis.id, amountBase: `-${total}`, asset },
        });
      }
    }

    for (const pool of EARN_POOL_CONFIG) {
      await prisma.earnPool.upsert({
        where: { asset: pool.asset },
        update: {
          apyBps: pool.apyBps,
          maxTvlBase: pool.maxTvlBase,
          enabled: true,
        },
        create: {
          asset: pool.asset,
          apyBps: pool.apyBps,
          maxTvlBase: pool.maxTvlBase,
          enabled: true,
        },
      });
      const account = await prisma.account.findFirst({
        where: { walletId: null, kind: "EARN_POOL", asset: pool.asset },
      });
      if (!account) {
        await prisma.account.create({ data: { kind: "EARN_POOL", asset: pool.asset } });
      }
    }
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
