import "dotenv/config";
import { PrismaClient, Asset, Chain } from "@prisma/client";
import { deriveWallet } from "../src/lib/crypto/derivation";
import { DRIPS, ASSET_DECIMALS } from "../src/lib/constants";
import { getAdminMnemonic, getSupportMnemonic, getUserMnemonic } from "../src/lib/platform";
import { simulatedTransactionHash } from "../src/lib/ledger";
import { EARN_POOL_CONFIG } from "../src/lib/earn-engine";
import { GENESIS_SUPPLY_UNITS, getGenesisSupplyTopUpBase } from "../src/lib/genesis-supply";

const prisma = new PrismaClient();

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

  const userMnemonic = getUserMnemonic();
  if (userMnemonic) {
    const user = await deriveWallet(userMnemonic);
    if (user.walletId === admin.walletId || user.walletId === support.walletId) {
      throw new Error("USER_MNEMONIC must be different from the admin and support mnemonics.");
    }
    await prisma.user.upsert({
      where: { walletId: user.walletId },
      update: { role: "USER" },
      create: { walletId: user.walletId, role: "USER" },
    });
    for (const wallet of [
      { chain: "ETH" as Chain, address: user.eth.address, path: user.eth.path, publicKey: user.eth.publicKey },
      { chain: "BTC" as Chain, address: user.btc.address, path: user.btc.path, publicKey: user.btc.publicKey },
      { chain: "SOL" as Chain, address: user.sol.address, path: user.sol.path, publicKey: user.sol.publicKey },
      { chain: "TRON" as Chain, address: user.trx.address, path: user.trx.path, publicKey: user.trx.publicKey },
      { chain: "DOGE" as Chain, address: user.doge.address, path: user.doge.path, publicKey: user.doge.publicKey },
      { chain: "LTC" as Chain, address: user.ltc.address, path: user.ltc.path, publicKey: user.ltc.publicKey },
      { chain: "XRP" as Chain, address: user.xrp.address, path: user.xrp.path, publicKey: user.xrp.publicKey },
    ]) {
      await prisma.wallet.upsert({
        where: { address: wallet.address },
        update: {
          walletId: user.walletId,
          chain: wallet.chain,
          derivationPath: wallet.path,
          publicKey: wallet.publicKey,
        },
        create: {
          walletId: user.walletId,
          chain: wallet.chain,
          address: wallet.address,
          derivationPath: wallet.path,
          publicKey: wallet.publicKey,
        },
      });
    }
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

    if (GENESIS_SUPPLY_UNITS[asset] === 0n) continue;

    const faucetPercentage = DRIPS[asset] === "0" ? 0n : 30n;
    const faucetSupply = units(asset, GENESIS_SUPPLY_UNITS[asset] * faucetPercentage / BigInt(100));
    const adminSupply = units(asset, GENESIS_SUPPLY_UNITS[asset] - GENESIS_SUPPLY_UNITS[asset] * faucetPercentage / BigInt(100));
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

    const supplementTotal = existing
      ? getGenesisSupplyTopUpBase(asset, existing.amountBase)
      : "0";
    if (BigInt(supplementTotal) > 0n && existing) {
      const supplementAmount = BigInt(supplementTotal);
      const supplementFaucetSupply = (supplementAmount * faucetPercentage / 100n).toString();
      const supplementAdminSupply = (supplementAmount - BigInt(supplementFaucetSupply)).toString();
      const idempotencyKey = `genesis-supply-v2-${asset}`;
      const existingSupplement = await prisma.transaction.findUnique({ where: { idempotencyKey } });

      if (!existingSupplement) {
        const supplementPayload = JSON.stringify({
          network: "ult-demo-1",
          genesis: true,
          genesisVersion: 2,
          targetSupplyUnits: GENESIS_SUPPLY_UNITS[asset].toString(),
          asset,
        });
        const supplementSignature = "sim_genesis_capacity_v2";
        const supplementHash = simulatedTransactionHash(asset, supplementPayload, supplementSignature);

        await prisma.$transaction(async (tx) => {
          const latestGenesisTransaction = await tx.transaction.findFirst({
            where: { from: "GENESIS", asset },
            orderBy: { nonce: "desc" },
            select: { nonce: true },
          });
          const supplement = await tx.transaction.create({
            data: {
              simHash: supplementHash,
              type: "FAUCET",
              from: "GENESIS",
              to: "TREASURY",
              asset,
              amountBase: supplementTotal,
              feeBase: "0",
              nonce: (latestGenesisTransaction?.nonce ?? 0) + 1,
              status: "CONFIRMED",
              signedPayload: supplementPayload,
              signature: supplementSignature,
              idempotencyKey,
              confirmations: 1,
              ts: new Date(),
            },
          });
          await tx.journalEntry.createMany({
            data: [
              { txId: supplement.id, accountId: genesis.id, amountBase: `-${supplementTotal}`, asset },
              { txId: supplement.id, accountId: faucet.id, amountBase: supplementFaucetSupply, asset },
              { txId: supplement.id, accountId: adminTreasury.id, amountBase: supplementAdminSupply, asset },
            ],
          });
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
