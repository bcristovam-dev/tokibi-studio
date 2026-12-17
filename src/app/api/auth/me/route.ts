import { NextResponse } from "next/server";
import { getAuthSession } from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getAuthSession(request);
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json(
    {
      authenticated: true,
      ...session,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
