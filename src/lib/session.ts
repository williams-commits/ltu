import { createHash, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";

const secret = () => new TextEncoder().encode(
  process.env.JWT_SECRET ?? "ult-demo-development-secret-change-me",
);

export async function createSession(walletId: string): Promise<string> {
  return new SignJWT({ walletId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(secret());
}

export async function getSessionWallet(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get("ult_session")?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return typeof payload.walletId === "string" ? payload.walletId : null;
  } catch {
    return null;
  }
}

export function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newNonce(): string {
  return randomUUID();
}
