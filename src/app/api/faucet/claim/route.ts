import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "User faucet disabled. Funds are available only through the admin console." },
    { status: 403 },
  );
}
