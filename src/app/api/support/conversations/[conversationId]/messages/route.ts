import { NextRequest, NextResponse } from "next/server";
import { SupportSenderRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSupportActor } from "@/lib/support-auth";
import { consumeRateLimit } from "@/lib/rate-limit";

const messageSchema = z.object({ body: z.string().trim().min(1).max(2000) });

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ conversationId: string }> },
) {
  const actor = await getSupportActor();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const body = messageSchema.safeParse(input);
  if (!body.success) return NextResponse.json({ error: "Message must be between 1 and 2000 characters" }, { status: 400 });

  const { conversationId } = await context.params;
  const conversation = await prisma.supportConversation.findUnique({
    where: { id: conversationId },
    select: { id: true, userWalletId: true, status: true },
  });
  const isSupportAgent = actor.role === "ADMIN" || actor.role === "SUPPORT";
  if (!conversation || (!isSupportAgent && conversation.userWalletId !== actor.walletId)) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }
  if (isSupportAgent && conversation.status !== "OPEN") {
    return NextResponse.json({ error: "This conversation is closed" }, { status: 409 });
  }
  if (!consumeRateLimit(`support-message:${actor.walletId}`, 30, 60_000)) {
    return NextResponse.json({ error: "Message limit reached. Try again shortly." }, { status: 429 });
  }

  const senderRole = isSupportAgent ? SupportSenderRole.ADMIN : SupportSenderRole.USER;
  const message = await prisma.$transaction(async (tx) => {
    const updated = await tx.supportConversation.updateMany({
      where: {
        id: conversationId,
        ...(isSupportAgent
          ? { status: "OPEN" as const }
          : { userWalletId: actor.walletId }),
      },
      data: { status: "OPEN", updatedAt: new Date() },
    });
    if (updated.count !== 1) return null;
    return tx.supportMessage.create({
      data: {
        conversationId,
        senderWalletId: actor.walletId,
        senderRole,
        body: body.data.body,
      },
      select: { id: true, conversationId: true, senderRole: true, body: true, createdAt: true },
    });
  });
  if (!message) return NextResponse.json({ error: "This conversation is closed" }, { status: 409 });
  return NextResponse.json({ message }, { status: 201 });
}
