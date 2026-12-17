import { NextResponse } from "next/server";
import { z } from "zod";
import { ChatGPTApiError, listChatGPTModels } from "@/server/llm/chatgpt-models";
import {
  extractChatGPTSessionId,
  getChatGPTConnection,
  loopbackOrigin,
} from "@/server/llm/chatgpt-session";
import { readModelPreference, saveModelPreference } from "@/server/llm/chatgpt-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const selectionSchema = z.object({
  slug: z.string().min(1).max(200).nullable(),
  effort: z.enum(["none", "minimal", "low", "medium", "high", "xhigh"]).nullish(),
});

async function handle(request: Request) {
  const origin = loopbackOrigin(request);
  const isSaving = request.method === "POST";
  if (!origin || (isSaving && request.headers.get("origin") !== origin)) {
    return new Response(null, { status: 403 });
  }

  const parsedInput = isSaving
    ? selectionSchema.safeParse(await request.json().catch(() => null))
    : undefined;
  if (parsedInput && !parsedInput.success) {
    return NextResponse.json({ error: "Seleção de modelo inválida." }, { status: 400 });
  }

  try {
    const connection = await getChatGPTConnection(extractChatGPTSessionId(request), true);
    if (!connection) {
      return NextResponse.json({ error: "Conecte sua conta ChatGPT." }, { status: 401 });
    }

    const signal = AbortSignal.any([
      connection.abort.signal,
      request.signal,
      AbortSignal.timeout(12_000),
    ]);

    const models = await listChatGPTModels(connection, signal);
    let preference = await readModelPreference(connection.registration);

    if (parsedInput?.success) {
      const { slug, effort } = parsedInput.data;
      const chosenModel = slug ? models.find((item) => item.slug === slug) : models[0];
      if (slug && !chosenModel) {
        return NextResponse.json(
          { error: "Este modelo não está disponível para a conta conectada." },
          { status: 400 },
        );
      }
      if (effort && !chosenModel?.efforts.includes(effort)) {
        return NextResponse.json(
          { error: "Este nível de raciocínio não está disponível para o modelo." },
          { status: 400 },
        );
      }

      preference =
        slug || effort
          ? {
              slug,
              name: slug ? (chosenModel?.name ?? null) : null,
              effort: effort ?? undefined,
            }
          : null;

      await saveModelPreference(connection.registration, preference);
    }

    return NextResponse.json(
      {
        models,
        preference,
        automatic: models[0] ?? null,
      },
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof ChatGPTApiError
            ? error.message
            : "Não foi possível acessar os modelos do ChatGPT.",
      },
      { status: 503 },
    );
  }
}

export { handle as GET, handle as POST };
