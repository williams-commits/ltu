import type { Asset } from "@/lib/constants";
import { getGenesisSupplyBase } from "@/lib/genesis-supply";

export const EARN_BPS_DENOMINATOR = 10_000n;
export const EARN_YEAR_MS = 365n * 24n * 60n * 60n * 1_000n;
export const EARN_POOL_CONFIG = [
  { asset: "USDC", apyBps: 500, maxTvlBase: getGenesisSupplyBase("USDC") },
  { asset: "ETH", apyBps: 300, maxTvlBase: getGenesisSupplyBase("ETH") },
  { asset: "BTC", apyBps: 200, maxTvlBase: getGenesisSupplyBase("BTC") },
  { asset: "SOL", apyBps: 400, maxTvlBase: getGenesisSupplyBase("SOL") },
  { asset: "CRO", apyBps: 250, maxTvlBase: getGenesisSupplyBase("CRO") },
  { asset: "BNB", apyBps: 350, maxTvlBase: getGenesisSupplyBase("BNB") },
  { asset: "USDT_ETH", apyBps: 450, maxTvlBase: getGenesisSupplyBase("USDT_ETH") },
  { asset: "USDT_SOL", apyBps: 450, maxTvlBase: getGenesisSupplyBase("USDT_SOL") },
  { asset: "USDT_BNB", apyBps: 450, maxTvlBase: getGenesisSupplyBase("USDT_BNB") },
  { asset: "TRX", apyBps: 300, maxTvlBase: getGenesisSupplyBase("TRX") },
  { asset: "USDT_TRON", apyBps: 450, maxTvlBase: getGenesisSupplyBase("USDT_TRON") },
  { asset: "DOGE", apyBps: 150, maxTvlBase: getGenesisSupplyBase("DOGE") },
  { asset: "LTC", apyBps: 200, maxTvlBase: getGenesisSupplyBase("LTC") },
  { asset: "XRP", apyBps: 250, maxTvlBase: getGenesisSupplyBase("XRP") },
  { asset: "LINK", apyBps: 300, maxTvlBase: getGenesisSupplyBase("LINK") },
  { asset: "UNI", apyBps: 350, maxTvlBase: getGenesisSupplyBase("UNI") },
  { asset: "PUMP", apyBps: 500, maxTvlBase: getGenesisSupplyBase("PUMP") },
  { asset: "WLFI", apyBps: 400, maxTvlBase: getGenesisSupplyBase("WLFI") },
  { asset: "PAXG", apyBps: 250, maxTvlBase: getGenesisSupplyBase("PAXG") },
  { asset: "XAUT", apyBps: 250, maxTvlBase: getGenesisSupplyBase("XAUT") },
  { asset: "ONDO", apyBps: 300, maxTvlBase: getGenesisSupplyBase("ONDO") },
  { asset: "AAVE", apyBps: 350, maxTvlBase: getGenesisSupplyBase("AAVE") },
  { asset: "MKR", apyBps: 400, maxTvlBase: getGenesisSupplyBase("MKR") },
  { asset: "COMP", apyBps: 300, maxTvlBase: getGenesisSupplyBase("COMP") },
  { asset: "CRV", apyBps: 250, maxTvlBase: getGenesisSupplyBase("CRV") },
  { asset: "ONEINCH", apyBps: 200, maxTvlBase: getGenesisSupplyBase("ONEINCH") },
  { asset: "PEPE", apyBps: 500, maxTvlBase: getGenesisSupplyBase("PEPE") },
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
