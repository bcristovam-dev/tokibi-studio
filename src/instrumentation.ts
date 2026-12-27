/** Chamado pelo Next.js uma vez, quando o servidor inicia. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startAutomationScheduler } = await import("@/server/automations/scheduler");
    startAutomationScheduler();
  }
}
