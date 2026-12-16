import { describe, expect, it } from "vitest";
import { advanceConfirmation, ConfirmationUpdater } from "./confirmation";

describe("confirmation progression", () => {
  it("uses a compare-and-set update so overlapping ticks cannot double-advance", async () => {
    let state = { status: "PENDING" as "PENDING" | "CONFIRMED", confirmations: 0, blockHeight: null as number | null };
    const updateMany: ConfirmationUpdater = async ({ where, data }) => {
      if (
        state.status !== where.status ||
        state.confirmations !== where.confirmations
      ) return { count: 0 };
      state = { ...state, status: data.status, confirmations: data.confirmations, blockHeight: data.blockHeight };
      return { count: 1 };
    };
    const staleSnapshot = { id: "tx-1", confirmations: 0, blockHeight: null };

    const overlapping = await Promise.all([
      advanceConfirmation(updateMany, staleSnapshot, 8, 2),
      advanceConfirmation(updateMany, staleSnapshot, 8, 2),
    ]);

    expect(overlapping.filter(Boolean)).toHaveLength(1);
    expect(state).toEqual({ status: "PENDING", confirmations: 1, blockHeight: 8 });

    const confirmed = await advanceConfirmation(updateMany, {
      ...staleSnapshot,
      confirmations: state.confirmations,
      blockHeight: state.blockHeight,
    }, 9, 2);

    expect(confirmed).toBe(true);
    expect(state).toEqual({ status: "CONFIRMED", confirmations: 2, blockHeight: 8 });
    expect(await advanceConfirmation(updateMany, staleSnapshot, 9, 2)).toBe(false);
  });
});
