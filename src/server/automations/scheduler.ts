import "server-only";
import { runDueCronAutomations } from "@/server/automations/cron-scheduler";

const globalForScheduler = globalThis as unknown as { tokibiSchedulerStarted?: boolean };

/**
 * Avalia as automações `cron` a cada minuto enquanto o servidor estiver no ar.
 * Roda uma vez por processo. Com várias instâncias, deixe `TOKIBI_SCHEDULER=off` em todas menos uma.
 */
export function startAutomationScheduler(): void {
  if (globalForScheduler.tokibiSchedulerStarted || process.env.TOKIBI_SCHEDULER === "off") return;
  globalForScheduler.tokibiSchedulerStarted = true;

  const scheduleNextMinute = () => {
    // Recalcula o intervalo a cada volta para não acumular atraso em relação ao relógio.
    const delay = 60_000 - (Date.now() % 60_000) + 50;
    setTimeout(() => {
      scheduleNextMinute();
      runDueCronAutomations().catch((error: unknown) => {
        const reason = error instanceof Error ? error.message : "erro desconhecido";
        console.error(`[scheduler] Falha ao avaliar automações agendadas: ${reason}`);
      });
    }, delay).unref();
  };

  scheduleNextMinute();
}
