import { describe, expect, it } from "vitest";
import {
  availableEarnCapacityBase,
  calculateAccruedRewardsBase,
  claimableRewardsBase,
  EARN_POOL_CONFIG,
  EARN_YEAR_MS,
} from "./earn-engine";
import { getGenesisSupplyBase } from "@/lib/genesis-supply";
import { ASSET_METADATA } from "@/lib/asset-metadata";

describe("earn engine calculations", () => {
  it("accrues exact base-unit rewards over elapsed time without floating point", () => {
    expect(calculateAccruedRewardsBase({
      principalBase: "100000000",
      accruedRewardsBase: "123",
      apyBps: 500,
      lastAccruedAt: new Date(0),
      now: new Date(Number(EARN_YEAR_MS)),
    })).toBe("5000123");
  });

  it("returns zero for future checkpoints and closed principal", () => {
    expect(calculateAccruedRewardsBase({
      principalBase: "0",
      accruedRewardsBase: "15",
      apyBps: 500,
      lastAccruedAt: new Date(10_000),
      now: new Date(0),
    })).toBe("15");
  });

  it("limits deposits to configured capacity and rewards to treasury reserves", () => {
    expect(availableEarnCapacityBase("1000", "800")).toBe("200");
    expect(availableEarnCapacityBase("1000", "1200")).toBe("0");
    expect(claimableRewardsBase("500", "300")).toBe("300");
    expect(claimableRewardsBase("200", "300")).toBe("200");
    expect(EARN_POOL_CONFIG.slice(0, 4).map((pool) => pool.asset)).toEqual(["USDC", "ETH", "BTC", "SOL"]);
    expect(new Set(EARN_POOL_CONFIG.map((pool) => pool.asset)).size).toBe(EARN_POOL_CONFIG.length);
  });

  it("sets every pool cap to its simulated-genesis supply target", () => {
    expect(EARN_POOL_CONFIG).toHaveLength(Object.keys(ASSET_METADATA).length);
    for (const pool of EARN_POOL_CONFIG) {
      expect(pool.maxTvlBase).toBe(getGenesisSupplyBase(pool.asset));
    }
  });
});
