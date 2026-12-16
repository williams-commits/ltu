import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canReadSupportConversation, getSupportActor } from "@/lib/support-auth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ conversationId: string }> },
) {
  const actor = await getSupportActor();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { conversationId } = await context.params;
  const initial = await prisma.supportConversation.findUnique({
    where: { id: conversationId },
    select: { userWalletId: true },
  });
  if (!initial || !canReadSupportConversation(actor, initial.userWalletId)) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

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
          const conversation = await prisma.supportConversation.findUnique({
            where: { id: conversationId },
            include: {
              user: { select: { handle: true } },
              messages: {
                orderBy: [{ createdAt: "desc" }, { id: "desc" }],
                take: 100,
                select: { id: true, conversationId: true, senderRole: true, body: true, createdAt: true },
              },
              _count: { select: { messages: true } },
            },
          });
          if (closed) return;
          if (!conversation || !canReadSupportConversation(actor, conversation.userWalletId)) {
            controller.enqueue(encoder.encode("event: close\ndata: {}\n\n"));
            controller.close();
            stop();
            return;
          }
          const messages = conversation.messages.reverse();
          const snapshot = `${conversation.status}:${conversation.updatedAt.getTime()}:${conversation._count.messages}`;
          if (snapshot !== previousSnapshot) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({
              conversation: { ...conversation, messages },
            })}\n\n`));
            previousSnapshot = snapshot;
          } else if (Date.now() - lastHeartbeat >= 15_000) {
            controller.enqueue(encoder.encode(": keep-alive\n\n"));
            lastHeartbeat = Date.now();
          }
          timer = setTimeout(() => void poll(), 2_000);
        } catch (error) {
          if (closed) return;
          console.error("[support/events] polling failed", error);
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
