import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { compatibleWalletChains } from "@/lib/address";
import { ASSET_METADATA } from "@/lib/asset-metadata";
import { NETWORK } from "@/lib/constants";
import { canonicalPayload, simHash, verifySenderSignature, type SignedPayload } from "@/lib/ledger";
import { getNextNonce } from "@/lib/ledger-engine";
import {
  availableEarnCapacityBase,
  calculateAccruedRewardsBase,
  claimableRewardsBase,
  EARN_BPS_DENOMINATOR,
} from "@/lib/earn-engine";
import type { Asset } from "@/lib/constants";

const actionSchema = z.object({
  payload: z.object({
    network: z.literal(NETWORK),
    chain: z.enum(["ETH", "CRO", "BNB", "BTC", "SOL", "TRON", "DOGE", "LTC", "XRP"]),
    from: z.string().min(1).max(256),
    to: z.string().min(1).max(256),
    asset: z.string().min(1),
    amountBase: z.string().regex(/^[1-9]\d{0,77}$/),
    feeBase: z.literal("0"),
    nonce: z.number().int().positive(),
    ts: z.string().datetime(),
    earn: z.object({
      action: z.enum(["DEPOSIT", "WITHDRAW", "CLAIM"]),
      positionId: z.string().min(1).max(128).optional(),
      asset: z.string().min(1),
      amountBase: z.string().regex(/^[1-9]\d{0,77}$/),
    }),
  }),
  signature: z.string().min(1).max(1024),
});

class EarnActionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function sumEntries(entries: readonly { amountBase: string }[]): bigint {
  return entries.reduce((sum, entry) => sum + BigInt(entry.amountBase), 0n);
}

async function getAccountBalance(kind: "USER" | "EARN_POOL" | "ADMIN_TREASURY", asset: Asset, walletId: string | null) {
  const account = await prisma.account.findFirst({
    where: { kind, asset, walletId },
    include: { entries: { select: { amountBase: true } } },
  });
  return { account, balance: sumEntries(account?.entries ?? []) };
}

export async function GET() {
  const walletId = await getSessionWallet();
  if (!walletId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [pools, positions] = await Promise.all([
    prisma.earnPool.findMany({ where: { enabled: true }, orderBy: { asset: "asc" } }),
    prisma.earnPosition.findMany({
      where: { walletId },
      include: { pool: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const now = new Date();
  const assets = [...new Set(pools.map((pool) => pool.asset))] as Asset[];
  const poolStates = await Promise.all(assets.map(async (asset) => {
    const [pool, account, rewardReserve, wallet] = await Promise.all([
      prisma.earnPool.findUnique({ where: { asset } }),
      getAccountBalance("EARN_POOL", asset, null),
      getAccountBalance("ADMIN_TREASURY", asset, null),
      prisma.wallet.findFirst({
        where: { walletId, chain: { in: compatibleWalletChains(ASSET_METADATA[asset].chain) } },
        select: { address: true },
      }),
    ]);
    if (!pool) return null;
    const tvlBase = account.balance.toString();
    const backedMaxBase = pool.apyBps > 0
      ? (rewardReserve.balance * EARN_BPS_DENOMINATOR / BigInt(pool.apyBps)).toString()
      : pool.maxTvlBase;
    const maxTvlBase = BigInt(pool.maxTvlBase) < BigInt(backedMaxBase) ? pool.maxTvlBase : backedMaxBase;
    return {
      asset,
      apyBps: pool.apyBps,
      maxTvlBase: maxTvlBase.toString(),
      tvlBase,
      availableBase: availableEarnCapacityBase(maxTvlBase.toString(), tvlBase),
      rewardReserveBase: rewardReserve.balance.toString(),
      fromAddress: wallet?.address ?? null,
      nonce: wallet ? await getNextNonce(prisma, wallet.address, asset) : null,
    };
  }));
  const poolByAsset = new Map(poolStates.filter((pool) => pool !== null).map((pool) => [pool.asset, pool]));
  const positionsWithAccrual = positions.map((position) => {
    const accruedRewardsBase = calculateAccruedRewardsBase({
      principalBase: position.principalBase,
      accruedRewardsBase: position.accruedRewardsBase,
      apyBps: position.pool.apyBps,
      lastAccruedAt: position.lastAccruedAt,
      now,
    });
    const pool = poolByAsset.get(position.asset as Asset);
    const claimableBase = pool
      ? claimableRewardsBase(accruedRewardsBase, pool.rewardReserveBase)
      : "0";
    return {
      id: position.id,
      asset: position.asset,
      principalBase: position.principalBase,
      accruedRewardsBase,
      claimableBase,
      apyBps: position.pool.apyBps,
      createdAt: position.createdAt.toISOString(),
      closedAt: position.closedAt?.toISOString() ?? null,
    };
  });

  return NextResponse.json({
    pools: poolStates.filter((pool) => pool !== null),
    positions: positionsWithAccrual,
    updatedAt: now.toISOString(),
  });
}

export async function POST(request: NextRequest) {
  const walletId = await getSessionWallet();
  if (!walletId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = actionSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid Earn action" }, { status: 400 });
  const payload = parsed.data.payload as SignedPayload;
  const earn = payload.earn;
  if (!earn || earn.asset !== payload.asset || earn.amountBase !== payload.amountBase) {
    return NextResponse.json({ error: "Signed Earn details do not match the transaction" }, { status: 400 });
  }
  if (!(earn.asset in ASSET_METADATA)) return NextResponse.json({ error: "Unsupported Earn asset" }, { status: 400 });
  const asset = earn.asset as Asset;
  const chain = ASSET_METADATA[asset].chain;
  const destination = earn.action === "DEPOSIT" ? "ULT_EARN_POOL" :
    earn.action === "WITHDRAW" ? "ULT_EARN_WITHDRAWAL" : "ULT_EARN_REWARDS";
  if (
    payload.chain !== chain ||
    payload.to !== destination ||
    payload.feeBase !== "0" ||
    Math.abs(Date.now() - Date.parse(payload.ts)) > 5 * 60_000
  ) {
    return NextResponse.json({ error: "Signed Earn transaction is invalid" }, { status: 400 });
  }
  if ((earn.action === "DEPOSIT" && earn.positionId) ||
      (earn.action !== "DEPOSIT" && !earn.positionId)) {
    return NextResponse.json({ error: "Earn position does not match the action" }, { status: 400 });
  }

  const senderWallet = await prisma.wallet.findUnique({ where: { address: payload.from } });
  if (!senderWallet || senderWallet.walletId !== walletId ||
      !compatibleWalletChains(chain).includes(senderWallet.chain)) {
    return NextResponse.json({ error: "Earn wallet does not match the session" }, { status: 403 });
  }
  if (senderWallet.frozen) return NextResponse.json({ error: "Wallet is frozen" }, { status: 403 });
  const [transferLock, earnLock] = await Promise.all([
    prisma.platformSetting.findUnique({ where: { key: "transfer_locked" } }),
    prisma.platformSetting.findUnique({ where: { key: "earn_locked" } }),
  ]);
  if (transferLock?.value === "true" || earnLock?.value === "true") {
    return NextResponse.json({ error: "Earn actions are temporarily locked" }, { status: 423 });
  }
  if (!verifySenderSignature(payload, parsed.data.signature, senderWallet.address, senderWallet.publicKey)) {
    return NextResponse.json({ error: "Invalid Earn action signature" }, { status: 401 });
  }

  const idempotencyKey = `earn:${walletId}:${asset}:${payload.nonce}`;
  const inputHash = simHash(payload, parsed.data.signature);
  try {
    const result = await prisma.$transaction(async (tx) => {
      const replay = await tx.transaction.findUnique({ where: { idempotencyKey } });
      if (replay) {
        if (replay.signedPayload !== canonicalPayload(payload) || replay.signature !== parsed.data.signature) {
          throw new EarnActionError("Earn action nonce was already used", 409);
        }
        return { simHash: replay.simHash, nonce: replay.nonce, replayed: true };
      }

      const pool = await tx.earnPool.findUnique({ where: { asset } });
      if (!pool?.enabled) throw new EarnActionError("This Earn pool is unavailable", 404);
      const position = earn.positionId
        ? await tx.earnPosition.findFirst({ where: { id: earn.positionId, walletId, asset } })
        : null;
      if (earn.positionId && !position) throw new EarnActionError("Earn position was not found", 404);

      const [userAccount, poolAccount, treasuryAccount] = await Promise.all([
        tx.account.findFirst({ where: { walletId, kind: "USER", asset } }),
        tx.account.findFirst({ where: { walletId: null, kind: "EARN_POOL", asset } }),
        tx.account.findFirst({ where: { walletId: null, kind: "ADMIN_TREASURY", asset } }),
      ]);
      if (!userAccount || !poolAccount || !treasuryAccount) {
        throw new EarnActionError("Earn ledger accounts are not initialized", 503);
      }
      const lockedAccountIds = [
        userAccount.id,
        poolAccount.id,
        treasuryAccount.id,
      ].sort();
      await tx.$queryRaw`SELECT "id" FROM "Account" WHERE "id" IN (${Prisma.join(lockedAccountIds)}) ORDER BY "id" FOR UPDATE`;
      if (position) {
        const lockedPositions = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "EarnPosition" WHERE "id" = ${position.id} AND "walletId" = ${walletId} FOR UPDATE
        `;
        if (!lockedPositions.length) throw new EarnActionError("Earn position was not found", 404);
      }

      const latestTransaction = await tx.transaction.findFirst({
        where: { from: senderWallet.address, asset },
        orderBy: { nonce: "desc" },
        select: { nonce: true },
      });
      if (payload.nonce !== (latestTransaction?.nonce ?? 0) + 1) {
        throw new EarnActionError("Wallet sequence changed; refresh Earn and try again", 409);
      }

      const now = new Date(payload.ts);
      let transactionType: "EARN_DEPOSIT" | "EARN_WITHDRAW" | "EARN_REWARD";
      let debitAccountId: string;
      let creditAccountId: string;
      let journalAmount: string;
      let updatedPosition: { id: string } | null = null;

      if (earn.action === "DEPOSIT") {
        const [userEntries, poolEntries, treasuryEntries] = await Promise.all([
          tx.journalEntry.findMany({ where: { accountId: userAccount.id, asset }, select: { amountBase: true } }),
          tx.journalEntry.findMany({ where: { accountId: poolAccount.id, asset }, select: { amountBase: true } }),
          tx.journalEntry.findMany({ where: { accountId: treasuryAccount.id, asset }, select: { amountBase: true } }),
        ]);
        if (sumEntries(userEntries) < BigInt(earn.amountBase)) {
          throw new EarnActionError("Insufficient wallet balance", 409);
        }
        const tvl = sumEntries(poolEntries);
        const rewardReserve = sumEntries(treasuryEntries);
        const rewardBackedMax = pool.apyBps > 0
          ? rewardReserve * EARN_BPS_DENOMINATOR / BigInt(pool.apyBps)
          : BigInt(pool.maxTvlBase);
        const effectiveMax = BigInt(pool.maxTvlBase) < rewardBackedMax ? BigInt(pool.maxTvlBase) : rewardBackedMax;
        if (tvl + BigInt(earn.amountBase) > effectiveMax) {
          throw new EarnActionError("This pool has insufficient remaining liquidity", 409);
        }
        const positionRecord = await tx.earnPosition.create({
          data: {
            walletId,
            asset,
            principalBase: earn.amountBase,
            lastAccruedAt: now,
          },
        });
        updatedPosition = { id: positionRecord.id };
        transactionType = "EARN_DEPOSIT";
        debitAccountId = userAccount.id;
        creditAccountId = poolAccount.id;
        journalAmount = earn.amountBase;
      } else {
        if (!position || (earn.action === "WITHDRAW" && position.closedAt)) {
          throw new EarnActionError("Earn position is closed", 409);
        }
        const accruedRewardsBase = calculateAccruedRewardsBase({
          principalBase: position.principalBase,
          accruedRewardsBase: position.accruedRewardsBase,
          apyBps: pool.apyBps,
          lastAccruedAt: position.lastAccruedAt,
          now,
        });
        if (earn.action === "WITHDRAW") {
          const poolEntries = await tx.journalEntry.findMany({
            where: { accountId: poolAccount.id, asset },
            select: { amountBase: true },
          });
          if (BigInt(earn.amountBase) > BigInt(position.principalBase) ||
              sumEntries(poolEntries) < BigInt(earn.amountBase)) {
            throw new EarnActionError("Withdrawal exceeds available principal", 409);
          }
          const remainingPrincipal = BigInt(position.principalBase) - BigInt(earn.amountBase);
          await tx.earnPosition.update({
            where: { id: position.id },
            data: {
              principalBase: remainingPrincipal.toString(),
              accruedRewardsBase,
              lastAccruedAt: now,
              closedAt: remainingPrincipal === 0n ? now : null,
            },
          });
          updatedPosition = { id: position.id };
          transactionType = "EARN_WITHDRAW";
          debitAccountId = poolAccount.id;
          creditAccountId = userAccount.id;
          journalAmount = earn.amountBase;
        } else {
          const reserveEntries = await tx.journalEntry.findMany({
            where: { accountId: treasuryAccount.id, asset },
            select: { amountBase: true },
          });
          const claimable = claimableRewardsBase(accruedRewardsBase, sumEntries(reserveEntries).toString());
          if (BigInt(earn.amountBase) > BigInt(claimable)) {
            throw new EarnActionError("Claim exceeds accrued rewards or available pool reserves", 409);
          }
          await tx.earnPosition.update({
            where: { id: position.id },
            data: {
              accruedRewardsBase: (BigInt(accruedRewardsBase) - BigInt(earn.amountBase)).toString(),
              lastAccruedAt: now,
            },
          });
          updatedPosition = { id: position.id };
          transactionType = "EARN_REWARD";
          debitAccountId = treasuryAccount.id;
          creditAccountId = userAccount.id;
          journalAmount = earn.amountBase;
        }
      }

      const transaction = await tx.transaction.create({
        data: {
          simHash: inputHash,
          type: transactionType,
          from: payload.from,
          to: payload.to,
          asset,
          amountBase: earn.amountBase,
          feeBase: "0",
          nonce: payload.nonce,
          signedPayload: canonicalPayload(payload),
          signature: parsed.data.signature,
          idempotencyKey,
          ts: now,
        },
      });
      await tx.journalEntry.createMany({
        data: [
          { txId: transaction.id, accountId: debitAccountId, amountBase: `-${journalAmount}`, asset },
          { txId: transaction.id, accountId: creditAccountId, amountBase: journalAmount, asset },
        ],
      });
      return {
        simHash: transaction.simHash,
        nonce: transaction.nonce,
        replayed: false,
        positionId: updatedPosition?.id ?? null,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof EarnActionError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({ error: "Earn action conflicted with another ledger update; refresh and try again" }, { status: 409 });
    }
    throw error;
  }
}
