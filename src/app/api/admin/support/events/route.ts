import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSupportActor } from "@/lib/support-auth";

export async function GET(request: Request) {
  const actor = await getSupportActor();
  if (actor?.role !== "ADMIN" && actor?.role !== "SUPPORT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  const stop = () => {
    closed = true;
    if (timer) clearTimeout(timer);
  };
  const stream = new ReadableStream({
    start(controller) {
      let previousSnapshot = "";
      let lastHeartbeat = Date.now();
      const poll = async () => {
        if (closed) return;
        try {
          const conversations = await prisma.supportConversation.findMany({
            orderBy: { updatedAt: "desc" },
            take: 100,
            include: {
              user: { select: { handle: true } },
              messages: {
                orderBy: { createdAt: "desc" },
                take: 1,
                select: { id: true, conversationId: true, senderRole: true, body: true, createdAt: true },
              },
              _count: { select: { messages: true } },
            },
          });
          if (closed) return;
          const snapshot = conversations.map((item) =>
            `${item.id}:${item.status}:${item.updatedAt.getTime()}:${item._count.messages}`,
          ).join("|");
          if (snapshot !== previousSnapshot) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ conversations })}\n\n`));
            previousSnapshot = snapshot;
          } else if (Date.now() - lastHeartbeat >= 15_000) {
            controller.enqueue(encoder.encode(": keep-alive\n\n"));
            lastHeartbeat = Date.now();
          }
          timer = setTimeout(() => void poll(), 2_500);
        } catch (error) {
          if (closed) return;
          console.error("[admin/support/events] polling failed", error);
          controller.error(error);
          stop();
        }
      };
      if (request.signal.aborted) {
        stop();
        controller.close();
        return;
      }
      request.signal.addEventListener("abort", stop, { once: true });
      void poll();
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
