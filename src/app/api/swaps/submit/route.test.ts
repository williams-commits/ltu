import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionWallet: vi.fn(),
  swapQuoteFindUnique: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    swapQuote: { findUnique: mocks.swapQuoteFindUnique },
  },
}));
vi.mock("@/lib/session", () => ({ getSessionWallet: mocks.getSessionWallet }));

import { POST } from "./route";

function request(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/swaps/submit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const quote = {
  id: "quote-1",
  walletId: "wallet-1",
  fromAsset: "USDC",
  toAsset: "ETH",
  amountInBase: "1000000",
  feeBase: "3000",
  amountOutBase: "500000000000000",
  fromAddress: "user-address",
  toAddress: "user-address",
  expiresAt: new Date(Date.now() + 30_000),
  execution: null,
};

const payload = {
  network: "ult-demo-1",
  chain: "ETH",
  from: "user-address",
  to: "treasury-address",
  asset: "USDC",
  amountBase: "1000000",
  feeBase: "3000",
  nonce: 1,
  ts: new Date().toISOString(),
  swap: {
    quoteId: "quote-1",
    fromAsset: "USDC",
    toAsset: "ETH",
    amountInBase: "1000000",
    amountOutBase: "500000000000000",
  },
};

afterEach(() => vi.clearAllMocks());

describe("internal swap submission API", () => {
  it("rejects unsigned-in clients before loading a quote", async () => {
    mocks.getSessionWallet.mockResolvedValue(null);

    const response = await POST(request({ quoteId: "quote-1", payload, signature: "signature" }));

    expect(response.status).toBe(401);
    expect(mocks.swapQuoteFindUnique).not.toHaveBeenCalled();
  });

  it("returns the original transaction IDs for an already executed quote", async () => {
    mocks.getSessionWallet.mockResolvedValue("wallet-1");
    mocks.swapQuoteFindUnique.mockResolvedValue({
      ...quote,
      execution: {
        inputTransaction: { simHash: "input-hash" },
        outputTransaction: { simHash: "output-hash" },
      },
    });

    const response = await POST(request({ quoteId: "quote-1", payload, signature: "signature" }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      inputSimHash: "input-hash",
      outputSimHash: "output-hash",
      replayed: true,
    });
  });

  it("rejects client-signed details that differ from the stored quote", async () => {
    mocks.getSessionWallet.mockResolvedValue("wallet-1");
    mocks.swapQuoteFindUnique.mockResolvedValue(quote);

    const response = await POST(request({
      quoteId: "quote-1",
      payload: { ...payload, swap: { ...payload.swap, toAsset: "BTC" } },
      signature: "signature",
    }));

    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/do not match the quote/i);
  });

  it("rejects a signature that changes the quoted swap fee", async () => {
    mocks.getSessionWallet.mockResolvedValue("wallet-1");
    mocks.swapQuoteFindUnique.mockResolvedValue(quote);

    const response = await POST(request({
      quoteId: "quote-1",
      payload: { ...payload, feeBase: "0" },
      signature: "signature",
    }));

    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/do not match the quote/i);
  });
});
