import { NextResponse } from "next/server";
import { AUTH_SESSION_COOKIE } from "@/server/auth/session";

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(AUTH_SESSION_COOKIE);
  return response;
}
