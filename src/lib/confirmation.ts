import { Transaction } from "@prisma/client";

export type ConfirmationUpdate = {
  where: {
    id: string;
    status: "PENDING";
    confirmations: number;
  };
  data: {
    confirmations: number;
    blockHeight: number;
    status: "PENDING" | "CONFIRMED";
  };
};
export type ConfirmationUpdater = (update: ConfirmationUpdate) => Promise<{ count: number }>;

export async function advanceConfirmation(
  updateMany: ConfirmationUpdater,
  transaction: Pick<Transaction, "id" | "confirmations" | "blockHeight">,
  blockHeight: number,
  requiredConfirmations: number,
): Promise<boolean> {
  const confirmations = transaction.confirmations + 1;
  const result = await updateMany({
    where: {
      id: transaction.id,
      status: "PENDING",
      confirmations: transaction.confirmations,
    },
    data: {
      confirmations,
      blockHeight: transaction.blockHeight ?? blockHeight,
      status: confirmations >= requiredConfirmations ? "CONFIRMED" : "PENDING",
    },
  });
  return result.count === 1;
}
