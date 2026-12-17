import { LLMock } from "@copilotkit/aimock";
import { registerTokibiScenarios } from "./scenarios";

async function main() {
  const port = Number(process.env.AIMOCK_PORT ?? 4010);
  const host = process.env.AIMOCK_HOST ?? "127.0.0.1";

  const mock = new LLMock({
    port,
    host,
    logLevel: "info",
  });

  registerTokibiScenarios(mock);

  await mock.start();

  console.log("");
  console.log(`Tokibi Studio AIMock rodando em ${mock.url}`);
  console.log(`Endpoint OpenAI-compatible: ${mock.url}/v1`);
  console.log("");
  console.log("Para usar no dev local offline, configure no .env:");
  console.log(`  LLM_BASE_URL="${mock.url}/v1"`);
  console.log('  LLM_API_KEY="aimock-local-key"');
  console.log("");

  const shutdown = async () => {
    console.log("\nEncerrando Tokibi Studio AIMock...");
    await mock.stop();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

main().catch((error) => {
  console.error("Erro ao iniciar AIMock:", error);
  process.exit(1);
});
