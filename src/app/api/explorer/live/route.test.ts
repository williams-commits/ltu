import { describe, expect, it, vi } from "vitest";

const { getPublicExplorerSnapshot } = vi.hoisted(() => ({
  getPublicExplorerSnapshot: vi.fn(),
}));

vi.mock("@/lib/server/explorer-live", () => ({ getPublicExplorerSnapshot }));

import { GET } from "./route";

describe("GET /api/explorer/live", () => {
  it("returns the public-chain snapshot without browser caching", async () => {
    const snapshot = {
      fetchedAt: "2026-01-01T00:00:00.000Z",
      networks: [{
        chain: "BTC",
        name: "Bitcoin Mainnet",
        source: "Blockstream Esplora",
        status: "online",
        error: null,
        height: 900_000,
        blocks: [],
        transactions: [],
      }],
    };
    getPublicExplorerSnapshot.mockResolvedValue(snapshot);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual(snapshot);
  });
});
