import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionWallet: vi.fn(),
  userFindUnique: vi.fn(),
  settingFindUnique: vi.fn(),
  walletFindFirst: vi.fn(),
  priceCacheFindUnique: vi.fn(),
  accountFindFirst: vi.fn(),
  swapQuoteCreate: vi.fn(),
  getNextNonce: vi.fn(),
  deriveWallet: vi.fn(),
  treasuryAddress: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.userFindUnique },
    platformSetting: { findUnique: mocks.settingFindUnique },
    wallet: { findFirst: mocks.walletFindFirst },
    priceCache: { findUnique: mocks.priceCacheFindUnique },
    account: { findFirst: mocks.accountFindFirst },
    swapQuote: { create: mocks.swapQuoteCreate },
  },
}));
vi.mock("@/lib/session", () => ({ getSessionWallet: mocks.getSessionWallet }));
vi.mock("@/lib/ledger-engine", () => ({ getNextNonce: mocks.getNextNonce }));
vi.mock("@/lib/crypto/derivation", () => ({ deriveWallet: mocks.deriveWallet }));
vi.mock("@/lib/platform", () => ({ getAdminMnemonic: () => "admin mnemonic" }));
vi.mock("@/lib/treasury", () => ({ treasuryAddress: mocks.treasuryAddress }));

import { POST } from "./route";

function request(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/swaps/quote", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function setupQuote() {
  mocks.getSessionWallet.mockResolvedValue("wallet-1");
  mocks.userFindUnique.mockResolvedValue({ walletId: "wallet-1" });
  mocks.settingFindUnique.mockResolvedValue(null);
  mocks.walletFindFirst
    .mockResolvedValueOnce({ walletId: "wallet-1", address: "from-address", frozen: false })
    .mockResolvedValueOnce({ walletId: "wallet-1", address: "to-address", frozen: false });
  mocks.priceCacheFindUnique.mockResolvedValue({
    updatedAt: new Date(),
    prices: {
      marketAssets: [
        { symbol: "USDC", priceUsd: 1 },
        { symbol: "ETH", priceUsd: 2000 },
      ],
    },
  });
  mocks.accountFindFirst
    .mockResolvedValueOnce({ entries: [{ amountBase: "2000000" }] })
    .mockResolvedValueOnce({ entries: [{ amountBase: "1000000000000000000" }] });
  mocks.getNextNonce.mockResolvedValue(1);
  mocks.deriveWallet.mockResolvedValue({ walletId: "admin-wallet" });
  mocks.treasuryAddress.mockReturnValue("treasury-address");
  mocks.swapQuoteCreate.mockImplementation(async ({ data }) => ({ id: "quote-1", ...data }));
}

afterEach(() => vi.clearAllMocks());

describe("internal swap quote API", () => {
  it("requires a signed-in wallet", async () => {
    mocks.getSessionWallet.mockResolvedValue(null);

    const response = await POST(request({ fromAsset: "USDC", toAsset: "ETH", amount: "1" }));

    expect(response.status).toBe(401);
    expect(mocks.swapQuoteCreate).not.toHaveBeenCalled();
  });

  it("returns an exact short-lived quote only when treasury inventory can cover it", async () => {
    setupQuote();

    const response = await POST(request({ fromAsset: "USDC", toAsset: "ETH", amount: "1" }));
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result).toMatchObject({
      quoteId: "quote-1",
      fromAsset: "USDC",
      toAsset: "ETH",
      amountInBase: "1000000",
      feeBase: "3000",
      amountOutBase: "500000000000000",
      nonce: 1,
      network: "ult-demo-1",
    });
    expect(mocks.swapQuoteCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        walletId: "wallet-1",
        feeBase: "3000",
        fromPriceUsd: "1",
        toPriceUsd: "2000",
      }),
    }));
  });

  it("rejects output beyond currently funded treasury inventory", async () => {
    setupQuote();
    mocks.accountFindFirst
      .mockReset()
      .mockResolvedValueOnce({ entries: [{ amountBase: "2000000" }] })
      .mockResolvedValueOnce({ entries: [{ amountBase: "499999999999999" }] });

    const response = await POST(request({ fromAsset: "USDC", toAsset: "ETH", amount: "1" }));

    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/treasury inventory is too low/i);
    expect(mocks.swapQuoteCreate).not.toHaveBeenCalled();
  });

  it("requires the input balance to also cover the fee", async () => {
    setupQuote();
    mocks.accountFindFirst
      .mockReset()
      .mockResolvedValueOnce({ entries: [{ amountBase: "1000000" }] })
      .mockResolvedValueOnce({ entries: [{ amountBase: "1000000000000000000" }] });

    const response = await POST(request({ fromAsset: "USDC", toAsset: "ETH", amount: "1" }));

    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/swap and fee/i);
    expect(mocks.swapQuoteCreate).not.toHaveBeenCalled();
  });

  it("rejects pairs with identical assets", async () => {
    mocks.getSessionWallet.mockResolvedValue("wallet-1");

    const response = await POST(request({ fromAsset: "USDC", toAsset: "USDC", amount: "1" }));

    expect(response.status).toBe(400);
    expect(mocks.swapQuoteCreate).not.toHaveBeenCalled();
  });
});
