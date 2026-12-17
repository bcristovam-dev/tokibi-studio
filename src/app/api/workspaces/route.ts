import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  AUTH_SESSION_COOKIE,
  createSessionToken,
  getAuthCookieOptions,
} from "@/server/auth/session";
import {
  createWorkspaceForUser,
  requireAuthSession,
} from "@/server/services/workspace.service";

export const dynamic = "force-dynamic";

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2, "Nome do workspace muito curto.").max(80),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuthSession(request);
    return NextResponse.json(
      {
        activeWorkspace: session.activeWorkspace,
        workspaces: session.workspaces,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao listar workspaces." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuthSession(request);
    const body = await request.json().catch(() => null);
    const parsed = createWorkspaceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Nome inválido." },
        { status: 400 },
      );
    }

    const workspace = await createWorkspaceForUser(session.user.id, parsed.data.name);
    const token = await createSessionToken({
      userId: session.user.id,
      email: session.user.email,
      activeWorkspaceId: workspace.id,
    });

    const response = NextResponse.json(
      {
        workspace: {
          id: workspace.id,
          name: workspace.name,
          slug: workspace.slug,
          role: "owner",
        },
      },
      { status: 201 },
    );
    response.cookies.set(AUTH_SESSION_COOKIE, token, getAuthCookieOptions());
    return response;
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao criar workspace." }, { status: 500 });
  }
}
