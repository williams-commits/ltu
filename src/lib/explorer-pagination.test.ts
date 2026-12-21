import { describe, expect, it } from "vitest";
import { getExplorerPagination } from "./explorer-pagination";

describe("combined explorer pagination", () => {
  it("limits each combined activity page to ten rows", () => {
    const pagination = getExplorerPagination(24, 2, 10);
    const rows = Array.from({ length: 24 }, (_, index) => index);

    expect(rows.slice(pagination.start, pagination.end)).toHaveLength(10);
    expect(pagination.totalPages).toBe(3);
  });

  it("clamps the current page when the combined result count shrinks", () => {
    expect(getExplorerPagination(21, 99, 10)).toMatchObject({
      page: 3,
      totalPages: 3,
      start: 20,
      end: 30,
    });
  });
});
