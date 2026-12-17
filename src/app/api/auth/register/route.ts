import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  AUTH_SESSION_COOKIE,
  createSessionToken,
  getAuthCookieOptions,
} from "@/server/auth/session";
import { registerUserWithWorkspace } from "@/server/services/workspace.service";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome (mínimo 2 caracteres).").max(100),
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(6, "A senha deve ter pelo menos 6 caracteres.").max(128),
  workspaceName: z.string().trim().min(2).max(80).optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
        { status: 400 },
      );
    }

    const { user, workspace } = await registerUserWithWorkspace(parsed.data);
    const token = await createSessionToken({
      userId: user.id,
      email: user.email,
      activeWorkspaceId: workspace.id,
    });

    const response = NextResponse.json(
      {
        user: { id: user.id, email: user.email, name: user.name },
        activeWorkspace: { id: workspace.id, name: workspace.name, slug: workspace.slug },
      },
      { status: 201 },
    );

    response.cookies.set(AUTH_SESSION_COOKIE, token, getAuthCookieOptions());
    return response;
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro interno ao criar conta." }, { status: 500 });
  }
}
