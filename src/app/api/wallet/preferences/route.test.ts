import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionWallet: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: mocks.userFindUnique,
      update: mocks.userUpdate,
    },
  },
}));
vi.mock("@/lib/session", () => ({ getSessionWallet: mocks.getSessionWallet }));

import { GET, PUT } from "./route";

function request(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/wallet/preferences", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

afterEach(() => vi.clearAllMocks());

describe("wallet preferences API", () => {
  it("does not return preferences without a wallet session", async () => {
    mocks.getSessionWallet.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(401);
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });

  it("hydrates a wallet's saved selection", async () => {
    mocks.getSessionWallet.mockResolvedValue("wallet-1");
    mocks.userFindUnique.mockResolvedValue({ visibleAssets: ["ETH", "USDC"] });

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect((await response.json()).visibleAssets).toEqual(["ETH", "USDC"]);
  });

  it("persists a de-duplicated supported-asset selection for the session wallet", async () => {
    mocks.getSessionWallet.mockResolvedValue("wallet-1");
    mocks.userUpdate.mockResolvedValue({ visibleAssets: ["ETH", "USDC"] });

    const response = await PUT(request({ visibleAssets: ["ETH", "USDC", "ETH"] }));

    expect(response.status).toBe(200);
    expect(mocks.userUpdate).toHaveBeenCalledWith({
      where: { walletId: "wallet-1" },
      data: { visibleAssets: ["ETH", "USDC"] },
      select: { visibleAssets: true },
    });
    expect((await response.json()).visibleAssets).toEqual(["ETH", "USDC"]);
  });

  it("rejects unsupported assets without writing preferences", async () => {
    mocks.getSessionWallet.mockResolvedValue("wallet-1");

    const response = await PUT(request({ visibleAssets: ["FAKE"] }));

    expect(response.status).toBe(400);
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });

  it("does not change preferences without a wallet session", async () => {
    mocks.getSessionWallet.mockResolvedValue(null);

    const response = await PUT(request({ visibleAssets: ["ETH"] }));

    expect(response.status).toBe(401);
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });
});
