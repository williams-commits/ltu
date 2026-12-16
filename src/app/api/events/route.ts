import { NextRequest } from "next/server";
import { getSessionWallet } from "@/lib/session";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const walletId = await getSessionWallet();
  if (!walletId) return new Response("Unauthorized", { status: 401 });
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = async () => {
        const walletAddresses = await prisma.wallet.findMany({
          where: { walletId },
          select: { address: true },
        });
        const addresses = walletAddresses.map((wallet) => wallet.address);
        const transactions = await prisma.transaction.findMany({
          where: {
            OR: [{ from: { in: addresses } }, { to: { in: addresses } }],
            status: { in: ["PENDING", "CONFIRMED"] },
          },
          orderBy: { createdAt: "desc" },
          take: 20,
        });
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(transactions)}\n\n`));
      };
      await send();
      const timer = setInterval(() => void send(), 3000);
      request.signal.addEventListener("abort", () => clearInterval(timer));
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" },
  });
}
