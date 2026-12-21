import type { Asset } from "@/lib/constants";

export const EARN_BPS_DENOMINATOR = 10_000n;
export const EARN_YEAR_MS = 365n * 24n * 60n * 60n * 1_000n;
export const EARN_POOL_CONFIG = [
  { asset: "USDC", apyBps: 500, maxTvlBase: "50000000000" },
  { asset: "ETH", apyBps: 300, maxTvlBase: "250000000000000000000" },
  { asset: "BTC", apyBps: 200, maxTvlBase: "1000000000" },
  { asset: "SOL", apyBps: 400, maxTvlBase: "5000000000000" },
  { asset: "CRO", apyBps: 250, maxTvlBase: "10000000000000000000000" },
  { asset: "BNB", apyBps: 350, maxTvlBase: "100000000000000000000" },
  { asset: "USDT_ETH", apyBps: 450, maxTvlBase: "50000000000" },
  { asset: "USDT_SOL", apyBps: 450, maxTvlBase: "50000000000" },
  { asset: "USDT_BNB", apyBps: 450, maxTvlBase: "50000000000" },
  { asset: "TRX", apyBps: 300, maxTvlBase: "1000000000000" },
  { asset: "USDT_TRON", apyBps: 450, maxTvlBase: "50000000000" },
  { asset: "DOGE", apyBps: 150, maxTvlBase: "100000000000000" },
  { asset: "LTC", apyBps: 200, maxTvlBase: "1000000000000" },
  { asset: "XRP", apyBps: 250, maxTvlBase: "1000000000000" },
  { asset: "LINK", apyBps: 300, maxTvlBase: "100000000000" },
  { asset: "UNI", apyBps: 350, maxTvlBase: "100000000000" },
  { asset: "PUMP", apyBps: 500, maxTvlBase: "1000000000000000000000" },
  { asset: "WLFI", apyBps: 400, maxTvlBase: "1000000000000000000000" },
  { asset: "PAXG", apyBps: 250, maxTvlBase: "10000000000" },
  { asset: "XAUT", apyBps: 250, maxTvlBase: "10000000000" },
  { asset: "ONDO", apyBps: 300, maxTvlBase: "1000000000000" },
  { asset: "AAVE", apyBps: 350, maxTvlBase: "10000000000" },
  { asset: "MKR", apyBps: 400, maxTvlBase: "1000000000" },
  { asset: "COMP", apyBps: 300, maxTvlBase: "10000000000" },
  { asset: "CRV", apyBps: 250, maxTvlBase: "100000000000" },
  { asset: "ONEINCH", apyBps: 200, maxTvlBase: "100000000000" },
  { asset: "PEPE", apyBps: 500, maxTvlBase: "1000000000000000000000" },
] as const satisfies readonly { asset: Asset; apyBps: number; maxTvlBase: string }[];

export function calculateAccruedRewardsBase(input: {
  principalBase: string;
  accruedRewardsBase: string;
  apyBps: number;
  lastAccruedAt: Date;
  now?: Date;
}): string {
  if (!/^\d+$/.test(input.principalBase) || !/^\d+$/.test(input.accruedRewardsBase)) {
    throw new Error("Earn balances must be unsigned base-unit integers");
  }
  if (!Number.isSafeInteger(input.apyBps) || input.apyBps < 0) {
    throw new Error("Earn APY must be a non-negative integer");
  }
  const elapsedMs = BigInt(Math.max(0, (input.now ?? new Date()).getTime() - input.lastAccruedAt.getTime()));
  const newlyAccrued =
    BigInt(input.principalBase) * BigInt(input.apyBps) * elapsedMs /
    (EARN_BPS_DENOMINATOR * EARN_YEAR_MS);
  return (BigInt(input.accruedRewardsBase) + newlyAccrued).toString();
}

export function availableEarnCapacityBase(maxTvlBase: string, tvlBase: string): string {
  if (!/^\d+$/.test(maxTvlBase) || !/^\d+$/.test(tvlBase)) {
    throw new Error("Earn liquidity must be unsigned base-unit integers");
  }
  const capacity = BigInt(maxTvlBase) - BigInt(tvlBase);
  return (capacity > 0n ? capacity : 0n).toString();
}

export function claimableRewardsBase(accruedBase: string, reserveBase: string): string {
  if (!/^\d+$/.test(accruedBase) || !/^\d+$/.test(reserveBase)) {
    throw new Error("Earn rewards and reserves must be unsigned base-unit integers");
  }
  const accrued = BigInt(accruedBase);
  const reserve = BigInt(reserveBase);
  return (accrued < reserve ? accrued : reserve).toString();
}
