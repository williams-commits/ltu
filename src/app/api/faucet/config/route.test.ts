import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { SUPPORTED_ASSETS } from "@/lib/asset-metadata";

const mocks = vi.hoisted(() => ({
  getSessionWallet: vi.fn(),
  userFindUnique: vi.fn(),
  configFindMany: vi.fn(),
  configUpsert: vi.fn(),
  accountFindMany: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.userFindUnique },
    faucetConfig: { findMany: mocks.configFindMany, upsert: mocks.configUpsert },
    account: { findMany: mocks.accountFindMany },
    auditLog: { create: mocks.auditCreate },
  },
}));
vi.mock("@/lib/session", () => ({ getSessionWallet: mocks.getSessionWallet }));

import { GET, POST } from "./route";

function request(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/faucet/config", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

afterEach(() => vi.clearAllMocks());

describe("admin faucet configuration", () => {
  it("denies users without the administrator role", async () => {
    mocks.getSessionWallet.mockResolvedValue("user-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "USER" });

    const response = await GET();

    expect(response.status).toBe(403);
    expect(mocks.configFindMany).not.toHaveBeenCalled();
  });

  it("returns a configuration row for every supported wallet asset", async () => {
    mocks.getSessionWallet.mockResolvedValue("admin-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "ADMIN" });
    mocks.configFindMany.mockResolvedValue([]);
    mocks.accountFindMany.mockResolvedValue([
      { asset: "USDT_ETH", entries: [{ amountBase: "1500000" }] },
      { asset: "USDT_ETH", entries: [{ amountBase: "2500000" }] },
    ]);

    const response = await GET();
    const result = await response.json();

    expect(result.config.map((config: { asset: string }) => config.asset)).toEqual([...SUPPORTED_ASSETS]);
    expect(result.config.every((config: { dripBase: string; cooldownSec: number }) =>
      config.dripBase === "0" && config.cooldownSec === 86_400,
    )).toBe(true);
    expect(result.config.find((config: { asset: string }) => config.asset === "USDT_ETH").reserveBase)
      .toBe("4000000");
  });

  it("upserts exact drip settings and records the change", async () => {
    mocks.getSessionWallet.mockResolvedValue("admin-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "ADMIN" });
    mocks.accountFindMany.mockResolvedValue([{ entries: [{ amountBase: "3000000" }] }]);
    mocks.configUpsert.mockResolvedValue({ asset: "USDT_ETH", dripBase: "2500000", cooldownSec: 3600 });
    mocks.auditCreate.mockResolvedValue({});

    const response = await POST(request({ asset: "USDT_ETH", dripBase: "2500000", cooldownSec: 3600 }));

    expect(response.status).toBe(200);
    expect(mocks.configUpsert).toHaveBeenCalledWith({
      where: { asset: "USDT_ETH" },
      update: { dripBase: "2500000", cooldownSec: 3600 },
      create: { asset: "USDT_ETH", dripBase: "2500000", cooldownSec: 3600 },
    });
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: "FAUCET_CONFIG" }),
    }));
  });

  it("rejects drips that exceed the funded faucet reserve", async () => {
    mocks.getSessionWallet.mockResolvedValue("admin-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "ADMIN" });
    mocks.accountFindMany.mockResolvedValue([{ entries: [{ amountBase: "2499999" }] }]);

    const response = await POST(request({ asset: "USDT_ETH", dripBase: "2500000", cooldownSec: 3600 }));

    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/exceeds the available faucet reserve/i);
    expect(mocks.configUpsert).not.toHaveBeenCalled();
  });

  it("rejects malformed or out-of-range drip settings", async () => {
    mocks.getSessionWallet.mockResolvedValue("admin-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "ADMIN" });

    const response = await POST(request({ asset: "USDT_ETH", dripBase: "2.5", cooldownSec: 0 }));

    expect(response.status).toBe(400);
    expect(mocks.configUpsert).not.toHaveBeenCalled();
  });
});
