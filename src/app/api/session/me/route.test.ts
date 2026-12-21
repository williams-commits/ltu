import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSessionWallet: vi.fn(),
  userFindUnique: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: mocks.userFindUnique } },
}));
vi.mock("@/lib/session", () => ({ getSessionWallet: mocks.getSessionWallet }));

import { GET } from "./route";

afterEach(() => vi.clearAllMocks());

describe("wallet session restoration", () => {
  it("returns authenticated wallet preferences without caching them", async () => {
    mocks.getSessionWallet.mockResolvedValue("wallet-1");
    mocks.userFindUnique.mockResolvedValue({
      walletId: "wallet-1",
      role: "USER",
      visibleAssets: ["ETH", "USDC"],
      wallets: [],
    });

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.userFindUnique).toHaveBeenCalledWith({
      where: { walletId: "wallet-1" },
      include: { wallets: true },
    });
    expect((await response.json()).user.visibleAssets).toEqual(["ETH", "USDC"]);
  });

  it("does not restore a wallet without its session cookie", async () => {
    mocks.getSessionWallet.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });

  it("expires a session if its wallet profile no longer exists", async () => {
    mocks.getSessionWallet.mockResolvedValue("deleted-wallet");
    mocks.userFindUnique.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(401);
    expect((await response.json()).authenticated).toBe(false);
  });
});
