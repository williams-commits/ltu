import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canReadSupportConversation, getSupportActor } from "@/lib/support-auth";

export async function GET(
  _request: Request,
  context: { params: Promise<{ conversationId: string }> },
) {
  const actor = await getSupportActor();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { conversationId } = await context.params;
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
  if (!conversation || !canReadSupportConversation(actor, conversation.userWalletId)) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }
  return NextResponse.json({ conversation: { ...conversation, messages: conversation.messages.reverse() } });
}
