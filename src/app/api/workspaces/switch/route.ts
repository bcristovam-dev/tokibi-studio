import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  AUTH_SESSION_COOKIE,
  createSessionToken,
  getAuthCookieOptions,
} from "@/server/auth/session";
import {
  assertWorkspaceMembership,
  requireAuthSession,
} from "@/server/services/workspace.service";

const switchSchema = z.object({
  workspaceId: z.string().uuid("workspaceId inválido."),
});

export async function POST(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const body = await request.json().catch(() => null);
    const parsed = switchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Workspace inválido." },
        { status: 400 },
      );
    }

    const membership = await assertWorkspaceMembership(session.user.id, parsed.data.workspaceId);

    const token = await createSessionToken({
      userId: session.user.id,
      email: session.user.email,
      activeWorkspaceId: membership.workspaceId,
    });

    const response = NextResponse.json({
      activeWorkspace: {
        id: membership.workspaceId,
        name: membership.name,
        slug: membership.slug,
        role: membership.role,
      },
    });
    response.cookies.set(AUTH_SESSION_COOKIE, token, getAuthCookieOptions());
    return response;
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao trocar de workspace." }, { status: 500 });
  }
}
