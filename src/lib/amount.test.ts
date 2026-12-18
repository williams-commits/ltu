import { describe, expect, it } from "vitest";
import { humanAmountToBase } from "@/lib/amount";

describe("humanAmountToBase", () => {
  it.each([
    ["1", "ETH", "1000000000000000000"],
    ["1", "USDC", "1000000"],
    ["1", "SOL", "1000000000"],
    ["0.5", "SOL", "500000000"],
    ["0.5", "USDC", "500000"],
    ["1", "BTC", "100000000"],
    ["1", "CRO", "1000000000000000000"],
  ] as const)("converts %s %s to exact base units", (amount, asset, expected) => {
    expect(humanAmountToBase(amount, asset)).toBe(expected);
  });

  it("accepts a decimal separator at the start or end of an amount", () => {
    expect(humanAmountToBase(".5", "SOL")).toBe("500000000");
    expect(humanAmountToBase("1.", "ETH")).toBe("1000000000000000000");
  });

  it("rejects amounts that exceed asset precision or are not positive", () => {
    expect(() => humanAmountToBase("0.0000000001", "SOL")).toThrow("Maximum 9 decimal places");
    expect(() => humanAmountToBase("0", "USDC")).toThrow("Amount must be positive");
    expect(() => humanAmountToBase("-1", "ETH")).toThrow("Enter a valid amount");
  });
});
