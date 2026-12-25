import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSessionWallet: vi.fn(),
  userFindUnique: vi.fn(),
  conversationFindMany: vi.fn(),
  conversationFindUnique: vi.fn(),
  conversationUpsert: vi.fn(),
  conversationUpdate: vi.fn(),
  conversationUpdateMany: vi.fn(),
  conversationDelete: vi.fn(),
  messageCreate: vi.fn(),
  auditCreate: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.userFindUnique },
    supportConversation: {
      findMany: mocks.conversationFindMany,
      findUnique: mocks.conversationFindUnique,
      upsert: mocks.conversationUpsert,
      update: mocks.conversationUpdate,
      updateMany: mocks.conversationUpdateMany,
      delete: mocks.conversationDelete,
    },
    supportMessage: { create: mocks.messageCreate },
    auditLog: { create: mocks.auditCreate },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/lib/session", () => ({ getSessionWallet: mocks.getSessionWallet }));

import { DELETE as deleteSupportConversation, GET as adminInbox, PATCH as updateSupportStatus } from "../admin/support/route";
import { GET as conversationEvents } from "./conversations/[conversationId]/events/route";
import { GET as getConversation } from "./conversations/[conversationId]/route";
import { POST as postMessage } from "./conversations/[conversationId]/messages/route";
import { GET as getMyConversation, POST as sendUserMessage } from "./conversations/route";

function request(path: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function context(conversationId = "conversation-1") {
  return { params: Promise.resolve({ conversationId }) };
}

afterEach(() => vi.clearAllMocks());

describe("support chat APIs", () => {
  it("creates or appends to the user's single support conversation", async () => {
    mocks.getSessionWallet.mockResolvedValue("user-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "USER" });
    const conversation = {
      id: "conversation-1",
      subject: "Wallet support",
      status: "OPEN",
      messages: [{ id: "message-1", body: "Please help me top up." }],
    };
    mocks.conversationUpsert.mockResolvedValue(conversation);

    const response = await sendUserMessage(request("/api/support/conversations", "POST", {
      body: "Please help me top up.",
    }));

    expect(response.status).toBe(201);
    expect((await response.json()).conversation.id).toBe("conversation-1");
    expect(mocks.conversationUpsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userWalletId: "user-wallet" },
      create: expect.objectContaining({
        userWalletId: "user-wallet",
        subject: "Wallet support",
        messages: { create: expect.objectContaining({ body: "Please help me top up.", senderRole: "USER" }) },
      }),
      update: expect.objectContaining({
        status: "OPEN",
        messages: { create: expect.objectContaining({ body: "Please help me top up.", senderRole: "USER" }) },
      }),
      include: {
        messages: {
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 100,
          select: { id: true, conversationId: true, senderRole: true, body: true, createdAt: true },
        },
        _count: { select: { messages: true } },
      },
    }));
  });

  it("prevents admin accounts from messaging through the user chat endpoint", async () => {
    mocks.getSessionWallet.mockResolvedValue("admin-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "ADMIN" });

    const response = await sendUserMessage(request("/api/support/conversations", "POST", {
      body: "This should not open as a user conversation.",
    }));

    expect(response.status).toBe(403);
    expect(mocks.conversationUpsert).not.toHaveBeenCalled();
  });

  it("returns only the authenticated user's single conversation", async () => {
    mocks.getSessionWallet.mockResolvedValue("user-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "USER" });
    mocks.conversationFindUnique.mockResolvedValue(null);

    const response = await getMyConversation();

    expect(response.status).toBe(200);
    expect((await response.json()).conversation).toBeNull();
    expect(mocks.conversationFindUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { userWalletId: "user-wallet" },
    }));
  });

  it("loads the existing wallet chat with its messages in chronological order", async () => {
    mocks.getSessionWallet.mockResolvedValue("user-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "USER" });
    mocks.conversationFindUnique.mockResolvedValue({
      id: "conversation-1",
      userWalletId: "user-wallet",
      messages: [
        { id: "message-2", body: "Second", createdAt: new Date("2026-01-02T00:00:00Z") },
        { id: "message-1", body: "First", createdAt: new Date("2026-01-01T00:00:00Z") },
      ],
    });

    const response = await getMyConversation();

    expect((await response.json()).conversation.messages.map((message: { id: string }) => message.id))
      .toEqual(["message-1", "message-2"]);
  });

  it("hides another user's conversation from an authenticated user", async () => {
    mocks.getSessionWallet.mockResolvedValue("other-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "USER" });
    mocks.conversationFindUnique.mockResolvedValue({
      id: "conversation-1",
      userWalletId: "owner-wallet",
      messages: [],
    });

    const response = await getConversation(request("/api/support/conversations/conversation-1", "GET"), context());

    expect(response.status).toBe(404);
  });

  it("reopens the same conversation when a user sends after it was closed", async () => {
    mocks.getSessionWallet.mockResolvedValue("user-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "USER" });
    mocks.conversationFindUnique.mockResolvedValue({
      id: "conversation-1",
      userWalletId: "user-wallet",
      status: "CLOSED",
    });
    mocks.conversationUpdateMany.mockResolvedValue({ count: 1 });
    mocks.messageCreate.mockResolvedValue({
      id: "message-user-2",
      conversationId: "conversation-1",
      senderWalletId: "user-wallet",
      senderRole: "USER",
      body: "Following up",
      createdAt: new Date().toISOString(),
    });
    mocks.transaction.mockImplementation(async (callback) => callback({
      supportConversation: { updateMany: mocks.conversationUpdateMany },
      supportMessage: { create: mocks.messageCreate },
    }));

    const response = await postMessage(
      request("/api/support/conversations/conversation-1/messages", "POST", { body: "Following up" }),
      context(),
    );

    expect(response.status).toBe(201);
    expect(mocks.conversationUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "conversation-1", userWalletId: "user-wallet" },
      data: expect.objectContaining({ status: "OPEN" }),
    }));
    expect(mocks.messageCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ body: "Following up", senderRole: "USER" }),
    }));
  });

  it("does not let a user post to another user's conversation", async () => {
    mocks.getSessionWallet.mockResolvedValue("other-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "USER" });
    mocks.conversationFindUnique.mockResolvedValue({
      id: "conversation-1",
      userWalletId: "owner-wallet",
      status: "OPEN",
    });

    const response = await postMessage(
      request("/api/support/conversations/conversation-1/messages", "POST", { body: "Intruding" }),
      context(),
    );

    expect(response.status).toBe(404);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("allows an admin to reply and atomically updates the conversation timestamp", async () => {
    mocks.getSessionWallet.mockResolvedValue("admin-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "ADMIN" });
    mocks.conversationFindUnique.mockResolvedValue({
      id: "conversation-1",
      userWalletId: "user-wallet",
      status: "OPEN",
    });
    mocks.conversationUpdateMany.mockResolvedValue({ count: 1 });
    mocks.messageCreate.mockResolvedValue({
      id: "message-admin-1",
      conversationId: "conversation-1",
      senderWalletId: "admin-wallet",
      senderRole: "ADMIN",
      body: "How can we help?",
      createdAt: new Date().toISOString(),
    });
    mocks.transaction.mockImplementation(async (callback) => callback({
      supportConversation: { updateMany: mocks.conversationUpdateMany },
      supportMessage: { create: mocks.messageCreate },
    }));

    const response = await postMessage(
      request("/api/support/conversations/conversation-1/messages", "POST", { body: "How can we help?" }),
      context(),
    );

    expect(response.status).toBe(201);
    expect(mocks.messageCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ senderWalletId: "admin-wallet", senderRole: "ADMIN" }),
    }));
  });

  it("streams the conversation snapshot to an authorized client", async () => {
    mocks.getSessionWallet.mockResolvedValue("user-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "USER" });
    mocks.conversationFindUnique
      .mockResolvedValueOnce({ userWalletId: "user-wallet" })
      .mockResolvedValueOnce({
        id: "conversation-1",
        userWalletId: "user-wallet",
        status: "OPEN",
        updatedAt: new Date(),
        _count: { messages: 1 },
        messages: [{ id: "message-1", body: "Saved reply", createdAt: new Date() }],
      });

    const response = await conversationEvents(
      request("/api/support/conversations/conversation-1/events", "GET"),
      context(),
    );
    const reader = response.body?.getReader();
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const firstEvent = await reader?.read();
    expect(new TextDecoder().decode(firstEvent?.value)).toContain("Saved reply");
    await reader?.cancel();
  });

  it("does not open a live stream for another user's conversation", async () => {
    mocks.getSessionWallet.mockResolvedValue("other-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "USER" });
    mocks.conversationFindUnique.mockResolvedValue({ userWalletId: "owner-wallet" });

    const response = await conversationEvents(
      request("/api/support/conversations/conversation-1/events", "GET"),
      context(),
    );

    expect(response.status).toBe(404);
  });

  it("restricts the admin inbox and audits admin status changes", async () => {
    mocks.getSessionWallet.mockResolvedValue("regular-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "USER" });

    const forbidden = await adminInbox();
    expect(forbidden.status).toBe(403);
    expect(mocks.conversationFindMany).not.toHaveBeenCalled();

    mocks.getSessionWallet.mockResolvedValue("admin-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "ADMIN" });
    mocks.conversationFindUnique.mockResolvedValue({ id: "conversation-1" });
    mocks.conversationUpdate.mockResolvedValue({
      id: "conversation-1",
      status: "CLOSED",
    });
    mocks.auditCreate.mockResolvedValue({});
    mocks.transaction.mockImplementation(async (callback) => callback({
      supportConversation: { update: mocks.conversationUpdate },
      auditLog: { create: mocks.auditCreate },
    }));

    const updated = await updateSupportStatus(request("/api/admin/support", "PATCH", {
      conversationId: "conversation-1",
      status: "CLOSED",
    }));

    expect(updated.status).toBe(200);
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: "SUPPORT_STATUS_CHANGE" }),
    }));
  });

  it("allows SUPPORT staff to read the inbox, reply, and change conversation status", async () => {
    mocks.getSessionWallet.mockResolvedValue("support-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "SUPPORT" });
    mocks.conversationFindMany.mockResolvedValue([{
      id: "conversation-1",
      userWalletId: "user-wallet",
      status: "OPEN",
      updatedAt: new Date(),
      user: { handle: "alice" },
      messages: [],
      _count: { messages: 0 },
    }]);

    const inbox = await adminInbox();
    expect(inbox.status).toBe(200);
    expect((await inbox.json()).conversations).toHaveLength(1);

    mocks.conversationFindUnique.mockResolvedValue({
      id: "conversation-1",
      userWalletId: "user-wallet",
      status: "OPEN",
    });
    mocks.conversationUpdateMany.mockResolvedValue({ count: 1 });
    mocks.messageCreate.mockResolvedValue({
      id: "support-message-1",
      conversationId: "conversation-1",
      senderWalletId: "support-wallet",
      senderRole: "ADMIN",
      body: "How can we help?",
      createdAt: new Date(),
    });
    mocks.transaction.mockImplementationOnce(async (callback) => callback({
      supportConversation: { updateMany: mocks.conversationUpdateMany },
      supportMessage: { create: mocks.messageCreate },
    }));

    const reply = await postMessage(
      request("/api/support/conversations/conversation-1/messages", "POST", { body: "How can we help?" }),
      context(),
    );
    expect(reply.status).toBe(201);
    expect(mocks.messageCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ senderWalletId: "support-wallet", senderRole: "ADMIN" }),
    }));

    mocks.conversationFindUnique.mockResolvedValue({ id: "conversation-1" });
    mocks.conversationUpdate.mockResolvedValue({ id: "conversation-1", status: "CLOSED" });
    mocks.auditCreate.mockResolvedValue({});
    mocks.transaction.mockImplementationOnce(async (callback) => callback({
      supportConversation: { update: mocks.conversationUpdate },
      auditLog: { create: mocks.auditCreate },
    }));

    const status = await updateSupportStatus(request("/api/admin/support", "PATCH", {
      conversationId: "conversation-1",
      status: "CLOSED",
    }));
    expect(status.status).toBe(200);
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ actorWalletId: "support-wallet", action: "SUPPORT_STATUS_CHANGE" }),
    }));
  });

  it("allows only ADMIN to delete a support conversation and audits the deletion", async () => {
    mocks.getSessionWallet.mockResolvedValue("support-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "SUPPORT" });

    const forbidden = await deleteSupportConversation(
      request("/api/admin/support", "DELETE", { conversationId: "conversation-1" }),
    );
    expect(forbidden.status).toBe(403);
    expect(mocks.conversationFindUnique).not.toHaveBeenCalled();
    expect(mocks.conversationDelete).not.toHaveBeenCalled();

    mocks.getSessionWallet.mockResolvedValue("admin-wallet");
    mocks.userFindUnique.mockResolvedValue({ role: "ADMIN" });
    mocks.conversationFindUnique.mockResolvedValue({
      id: "conversation-1",
      userWalletId: "user-wallet",
      status: "CLOSED",
      _count: { messages: 3 },
    });
    mocks.conversationDelete.mockResolvedValue({ id: "conversation-1" });
    mocks.auditCreate.mockResolvedValue({});
    mocks.transaction.mockImplementation(async (callback) => callback({
      supportConversation: { delete: mocks.conversationDelete },
      auditLog: { create: mocks.auditCreate },
    }));

    const response = await deleteSupportConversation(
      request("/api/admin/support", "DELETE", { conversationId: "conversation-1" }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true, conversationId: "conversation-1" });
    expect(mocks.conversationDelete).toHaveBeenCalledWith({ where: { id: "conversation-1" } });
    expect(mocks.auditCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        actorWalletId: "admin-wallet",
        action: "SUPPORT_CONVERSATION_DELETE",
        meta: expect.objectContaining({
          conversationId: "conversation-1",
          userWalletId: "user-wallet",
          messageCount: 3,
        }),
      }),
    }));
  });
});
