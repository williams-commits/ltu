import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  count: vi.fn(),
  groupBy: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    transaction: {
      findMany: mocks.findMany,
      count: mocks.count,
      groupBy: mocks.groupBy,
    },
  },
}));

import { GET } from "./route";

afterEach(() => {
  vi.clearAllMocks();
});

describe("explorer overview pagination", () => {
  it("prefetches enough wallet transactions for the combined activity page", async () => {
    mocks.findMany.mockResolvedValue([]);
    mocks.count.mockResolvedValue(25);
    mocks.groupBy.mockResolvedValue([]);

    const response = await GET(
      new NextRequest("http://localhost/api/explorer/overview?page=2"),
    );
    const result = await response.json();

    expect(result).toMatchObject({ page: 2, pageSize: 10 });
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 0,
        take: 20,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
    );
  });

  it("caps prefetching at the number of matching wallet transactions", async () => {
    mocks.findMany.mockResolvedValue([]);
    mocks.count.mockResolvedValue(25);
    mocks.groupBy.mockResolvedValue([]);

    const response = await GET(
      new NextRequest("http://localhost/api/explorer/overview?page=99"),
    );
    const result = await response.json();

    expect(result).toMatchObject({ page: 99, pageSize: 10 });
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 25 }),
    );
  });
});
