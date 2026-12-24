import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSessionWallet: vi.fn(),
  userFindUnique: vi.fn(),
}));

vi.mock("@/lib/session", () => ({ getSessionWallet: mocks.getSessionWallet }));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: mocks.userFindUnique } },
}));
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    notFound: vi.fn(() => {
      throw new Error("NEXT_NOT_FOUND");
    }),
  };
});

import { notFound } from "next/navigation";
import AdminPage from "./page";

afterEach(() => vi.clearAllMocks());

describe("admin page access", () => {
  it("renders not found when there is no wallet session", async () => {
    mocks.getSessionWallet.mockResolvedValue(null);

    await expect(AdminPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });

  it("renders not found for an ordinary wallet", async () => {
    mocks.getSessionWallet.mockResolvedValue("user-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "USER" });

    await expect(AdminPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledOnce();
  });

  it.each(["ADMIN", "SUPPORT"] as const)("allows the %s wallet", async (role) => {
    mocks.getSessionWallet.mockResolvedValue(`${role.toLowerCase()}-wallet`);
    mocks.userFindUnique.mockResolvedValue({ role });

    const page = await AdminPage();

    expect(page).toMatchObject({ props: { initialRole: role } });
  });
});
