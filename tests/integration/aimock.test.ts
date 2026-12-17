import { LLMock } from "@copilotkit/aimock";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { registerTokibiScenarios } from "../aimock/scenarios";

interface OpenAIChatResponse {
  id: string;
  choices: Array<{
    message: {
      role: string;
      content: string | null;
      tool_calls?: Array<{
        id: string;
        type: string;
        function: {
          name: string;
          arguments: string;
        };
      }>;
    };
  }>;
}

describe("AIMock — Cenários determinísticos e Chaos Testing do Tokibi Studio", () => {
  let mock: LLMock;

  beforeAll(async () => {
    mock = new LLMock({
      port: 0,
      host: "127.0.0.1",
      logLevel: "silent",
    });
    registerTokibiScenarios(mock);
    await mock.start();
  });

  beforeEach(() => {
    mock.clearRequests();
    mock.clearChaos();
  });

  afterAll(async () => {
    await mock.stop();
  });

  async function sendChatCompletion(userMessage: string) {
    return fetch(`${mock.url}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer aimock-test-key",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content: userMessage }],
      }),
    });
  }

  it("retorna resposta determinística em português para saudação", async () => {
    const response = await sendChatCompletion("Olá, testando o Tokibi Assistant!");
    expect(response.status).toBe(200);

    const payload = (await response.json()) as OpenAIChatResponse;
    expect(payload.choices[0]?.message.content).toContain("Tokibi Assistant");
    expect(mock.getRequests()).toHaveLength(1);
  });

  it("emite tool_call determinística para consulta de resumo do workspace", async () => {
    const response = await sendChatCompletion("Me dê um resumo do meu workspace");
    expect(response.status).toBe(200);

    const payload = (await response.json()) as OpenAIChatResponse;
    const toolCall = payload.choices[0]?.message.tool_calls?.[0];
    expect(toolCall?.function.name).toBe("getWorkspaceSummaryTool");
    expect(JSON.parse(toolCall?.function.arguments ?? "{}")).toEqual({
      workspaceSlug: "tokibi-demo",
    });
  });

  it("simula resposta de aprovação humana (HITL) para ações de escrita", async () => {
    const response = await sendChatCompletion("Quero aprovar reembolso do pedido #1042");
    expect(response.status).toBe(200);

    const payload = (await response.json()) as OpenAIChatResponse;
    expect(payload.choices[0]?.message.content).toContain("HITL");
  });

  it("Chaos Testing: injeta erro HTTP 500 via nextRequestError e recupera na chamada seguinte", async () => {
    mock.nextRequestError(500, {
      message: "Falha injetada via Chaos",
      type: "server_error",
      code: "chaos_500",
    });

    const failed = await sendChatCompletion("Olá");
    expect(failed.status).toBe(500);

    const recovered = await sendChatCompletion("Olá");
    expect(recovered.status).toBe(200);
  });

  it("Chaos Testing: injeta rate limit HTTP 429 por fixture de caos", async () => {
    const response = await sendChatCompletion("__chaos_429__");
    expect(response.status).toBe(429);
  });

  it("Chaos Testing: aplica dropRate=1.0 global e restaura com clearChaos()", async () => {
    mock.setChaos({ dropRate: 1.0 });
    const dropped = await sendChatCompletion("Olá");
    expect(dropped.status).toBeGreaterThanOrEqual(500);

    mock.clearChaos();
    const ok = await sendChatCompletion("Olá");
    expect(ok.status).toBe(200);
  });
});
