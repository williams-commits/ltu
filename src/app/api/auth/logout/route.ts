import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { tokenHash } from "@/lib/session";

export async function POST() {
  const token = (await cookies()).get("ult_session")?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: tokenHash(token) } });
  const response = NextResponse.json({ ok: true });
  response.cookies.set("ult_session", "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}
