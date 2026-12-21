import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import { ASSET_DECIMALS } from "@/lib/constants";

export async function GET() {
  const walletId = await getSessionWallet();
  const actor = walletId ? await prisma.user.findUnique({ where: { walletId } }) : null;
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const users = await prisma.user.findMany({
    where: { role: "USER" },
    include: {
      wallets: true,
      accounts: { include: { entries: true } },
      recoveryBackup: { select: { walletId: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const wallets = users.map((user) => {
    const balances = Object.fromEntries(Object.keys(ASSET_DECIMALS).map((asset) => [asset, "0"])) as Record<string, string>;
    for (const account of user.accounts) {
      if (account.kind !== "USER") continue;
      const total = account.entries.reduce((sum, entry) => sum + BigInt(entry.amountBase), BigInt(0));
      balances[account.asset] = total.toString();
    }
    const addresses = Object.fromEntries(user.wallets.map((wallet) => [wallet.chain, wallet.address]));
    const evmAddress = addresses.ETH ?? addresses.CRO ?? addresses.BNB;
    if (evmAddress) {
      addresses.ETH ??= evmAddress;
      addresses.CRO ??= evmAddress;
      addresses.BNB ??= evmAddress;
    }

    return {
      walletId: user.walletId,
      handle: user.handle,
      createdAt: user.createdAt,
      frozen: user.wallets.some((wallet) => wallet.frozen),
      hasRecoveryBackup: Boolean(user.recoveryBackup),
      addresses,
      balances,
    };
  });

  return NextResponse.json({ wallets });
}
