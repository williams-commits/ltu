import { NextResponse } from "next/server";
import { getPublicExplorerSnapshot } from "@/lib/server/explorer-live";

export async function GET() {
  const snapshot = await getPublicExplorerSnapshot();
  return NextResponse.json(snapshot, {
    headers: { "Cache-Control": "no-store" },
  });
}
