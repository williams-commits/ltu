import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSessionWallet: vi.fn(),
  accountFindMany: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { account: { findMany: mocks.accountFindMany } },
}));
vi.mock("@/lib/session", () => ({ getSessionWallet: mocks.getSessionWallet }));

import { GET } from "./route";

afterEach(() => vi.clearAllMocks());

describe("swap liquidity API", () => {
  it("requires an authenticated wallet", async () => {
    mocks.getSessionWallet.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(401);
    expect(mocks.accountFindMany).not.toHaveBeenCalled();
  });

  it("returns only supported assets with positive treasury balances", async () => {
    mocks.getSessionWallet.mockResolvedValue("wallet-1");
    mocks.accountFindMany.mockResolvedValue([
      { asset: "ETH", entries: [{ amountBase: "100" }, { amountBase: "-20" }] },
      { asset: "BTC", entries: [{ amountBase: "0" }] },
      { asset: "NOT_AN_ASSET", entries: [{ amountBase: "500" }] },
    ]);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ availableAssets: ["ETH"] });
    expect(mocks.accountFindMany).toHaveBeenCalledWith({
      where: { walletId: null, kind: "ADMIN_TREASURY" },
      select: { asset: true, entries: { select: { amountBase: true } } },
    });
  });
});
