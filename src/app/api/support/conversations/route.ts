import { NextRequest, NextResponse } from "next/server";
import { SupportSenderRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSupportActor } from "@/lib/support-auth";
import { consumeRateLimit } from "@/lib/rate-limit";

const messageSchema = z.object({ body: z.string().trim().min(1).max(2000) });

export async function GET() {
  const actor = await getSupportActor();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const conversation = await prisma.supportConversation.findUnique({
    where: { userWalletId: actor.walletId },
    include: {
      messages: {
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { id: true, conversationId: true, senderRole: true, body: true, createdAt: true },
      },
      _count: { select: { messages: true } },
    },
  });
  return NextResponse.json({
    conversation: conversation
      ? { ...conversation, messages: conversation.messages.reverse() }
      : null,
  });
}

export async function POST(request: NextRequest) {
  const actor = await getSupportActor();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.role !== "USER") return NextResponse.json({ error: "Only users can message support" }, { status: 403 });

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const body = messageSchema.safeParse(input);
  if (!body.success) return NextResponse.json({ error: "Message must be between 1 and 2000 characters" }, { status: 400 });
  if (!consumeRateLimit(`support-message:${actor.walletId}`, 30, 60_000)) {
    return NextResponse.json({ error: "Message limit reached. Try again shortly." }, { status: 429 });
  }

  const conversation = await prisma.supportConversation.upsert({
    where: { userWalletId: actor.walletId },
    create: {
      userWalletId: actor.walletId,
      subject: "Wallet support",
      messages: {
        create: {
          senderWalletId: actor.walletId,
          senderRole: SupportSenderRole.USER,
          body: body.data.body,
        },
      },
    },
    update: {
      status: "OPEN",
      updatedAt: new Date(),
      messages: {
        create: {
          senderWalletId: actor.walletId,
          senderRole: SupportSenderRole.USER,
          body: body.data.body,
        },
      },
    },
    include: {
      messages: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 100,
        select: { id: true, conversationId: true, senderRole: true, body: true, createdAt: true },
      },
      _count: { select: { messages: true } },
    },
  });
  return NextResponse.json({
    conversation: { ...conversation, messages: conversation.messages.reverse() },
  }, { status: 201 });
}
