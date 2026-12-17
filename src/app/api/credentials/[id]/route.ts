import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { deleteWorkspaceCredential } from "@/server/services/credential.service";
import { requireAuthSession } from "@/server/services/workspace.service";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuthSession(request);
    const { id } = await context.params;
    await deleteWorkspaceCredential(session.activeWorkspace.id, id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.safeMessage }, { status: error.httpStatus });
    }
    return NextResponse.json({ error: "Erro ao remover credencial." }, { status: 500 });
  }
}
