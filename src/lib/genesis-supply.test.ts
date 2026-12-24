import { describe, expect, it } from "vitest";
import {
  GENESIS_SUPPLY_UNITS,
  getGenesisSupplyBase,
  getGenesisSupplyTopUpBase,
} from "@/lib/genesis-supply";

describe("simulated genesis supply targets", () => {
  it("sets the same whole-unit supply target per asset and tops up only the difference", () => {
    expect(GENESIS_SUPPLY_UNITS.USDT_ETH).toBe(GENESIS_SUPPLY_UNITS.ETH);
    expect(getGenesisSupplyBase("USDT_ETH")).toBe("10000000000000000000000000000000000000");
    const existingSupplyBase = (1_000_000n * 10n ** 6n).toString();
    expect(getGenesisSupplyTopUpBase("USDT_ETH", existingSupplyBase)).toBe(
      (BigInt(getGenesisSupplyBase("USDT_ETH")) - BigInt(existingSupplyBase)).toString(),
    );
    expect(getGenesisSupplyTopUpBase("USDT_ETH", getGenesisSupplyBase("USDT_ETH"))).toBe("0");
  });

  it("scales target supply using each asset's decimals and rejects invalid current supply", () => {
    expect(getGenesisSupplyBase("USDT_BNB")).toBe(
      (GENESIS_SUPPLY_UNITS.USDT_BNB * 10n ** 18n).toString(),
    );
    expect(() => getGenesisSupplyTopUpBase("USDT_ETH", "-1")).toThrow("unsigned base-unit integer");
  });
});
