import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  AUTH_SESSION_COOKIE,
  createSessionToken,
  getAuthCookieOptions,
} from "@/server/auth/session";
import { authenticateUser } from "@/server/services/workspace.service";

const loginSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(1, "Informe sua senha."),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados de login inválidos." },
        { status: 400 },
      );
    }

    const { user, activeWorkspace, workspaces } = await authenticateUser(parsed.data);
    const token = await createSessionToken({
      userId: user.id,
      email: user.email,
      activeWorkspaceId: activeWorkspace.id,
    });

    const response = NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name },
      activeWorkspace,
      workspaces,
    });

    response.cookies.set(AUTH_SESSION_COOKIE, token, getAuthCookieOptions());
    return response;
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro interno ao autenticar." }, { status: 500 });
  }
}
