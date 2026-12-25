import { NextRequest, NextResponse } from "next/server";
import { SupportStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSupportActor } from "@/lib/support-auth";

export async function GET() {
  const actor = await getSupportActor();
  if (actor?.role !== "ADMIN" && actor?.role !== "SUPPORT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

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
  return NextResponse.json({ conversations });
}

export async function PATCH(request: NextRequest) {
  const actor = await getSupportActor();
  if (actor?.role !== "ADMIN" && actor?.role !== "SUPPORT") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const body = z.object({
    conversationId: z.string().min(1),
    status: z.enum(["OPEN", "CLOSED"]),
  }).safeParse(input);
  if (!body.success) return NextResponse.json({ error: "Invalid support status update" }, { status: 400 });

  const exists = await prisma.supportConversation.findUnique({
    where: { id: body.data.conversationId },
    select: { id: true },
  });
  if (!exists) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });

  const status = body.data.status as SupportStatus;
  const conversation = await prisma.$transaction(async (tx) => {
    const updated = await tx.supportConversation.update({
      where: { id: body.data.conversationId },
      data: { status, updatedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        actorWalletId: actor.walletId,
        action: "SUPPORT_STATUS_CHANGE",
        meta: { conversationId: updated.id, status: updated.status },
      },
    });
    return updated;
  });
  return NextResponse.json({ conversation });
}

export async function DELETE(request: NextRequest) {
  const actor = await getSupportActor();
  if (actor?.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const body = z.object({
    conversationId: z.string().min(1),
  }).safeParse(input);
  if (!body.success) return NextResponse.json({ error: "Invalid support conversation deletion" }, { status: 400 });

  const conversation = await prisma.supportConversation.findUnique({
    where: { id: body.data.conversationId },
    select: {
      id: true,
      userWalletId: true,
      status: true,
      _count: { select: { messages: true } },
    },
  });
  if (!conversation) return NextResponse.json({ error: "Conversation not found" }, { status: 404 });

  await prisma.$transaction(async (tx) => {
    await tx.supportConversation.delete({ where: { id: conversation.id } });
    await tx.auditLog.create({
      data: {
        actorWalletId: actor.walletId,
        action: "SUPPORT_CONVERSATION_DELETE",
        meta: {
          conversationId: conversation.id,
          userWalletId: conversation.userWalletId,
          status: conversation.status,
          messageCount: conversation._count.messages,
        },
      },
    });
  });
  return NextResponse.json({ deleted: true, conversationId: conversation.id });
}
