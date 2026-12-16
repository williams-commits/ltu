import { NextRequest, NextResponse } from "next/server";
import { SupportSenderRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSupportActor } from "@/lib/support-auth";
import { consumeRateLimit } from "@/lib/rate-limit";

const createSchema = z.object({
  subject: z.string().trim().min(3).max(120),
  body: z.string().trim().min(1).max(2000),
});

export async function GET() {
  const actor = await getSupportActor();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const conversations = await prisma.supportConversation.findMany({
    where: { userWalletId: actor.walletId },
    orderBy: { updatedAt: "desc" },
    take: 50,
    include: {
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

export async function POST(request: NextRequest) {
  const actor = await getSupportActor();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (actor.role !== "USER") return NextResponse.json({ error: "Only users can open support conversations" }, { status: 403 });

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const body = createSchema.safeParse(input);
  if (!body.success) return NextResponse.json({ error: "Subject and message are required" }, { status: 400 });
  if (!consumeRateLimit(`support-create:${actor.walletId}`, 10, 60_000)) {
    return NextResponse.json({ error: "Too many new support requests. Try again shortly." }, { status: 429 });
  }

  const conversation = await prisma.supportConversation.create({
    data: {
      userWalletId: actor.walletId,
      subject: body.data.subject,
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
        select: { id: true, conversationId: true, senderRole: true, body: true, createdAt: true },
      },
    },
  });
  return NextResponse.json({ conversation }, { status: 201 });
}
