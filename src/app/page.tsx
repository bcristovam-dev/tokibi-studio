import { Activity, Database, LayoutDashboard, ShieldCheck, Workflow } from "lucide-react";
import { ChatGPTConnectBar } from "@/components/copilot/chatgpt-connect-bar";
import { StudioCopilotPanel } from "@/components/copilot/studio-copilot-panel";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const modules = [
  {
    title: "API Studio",
    description: "Cadastro e teste de APIs REST com proxy anti-SSRF e cofre AES-256-GCM.",
    icon: ShieldCheck,
    phase: "Fase 1",
  },
  {
    title: "DataSets & Tools Dinâmicas",
    description: "Camada semântica tabular, cache TTL e tools Zod separadas em leitura e escrita.",
    icon: Database,
    phase: "Fase 2",
  },
  {
    title: "Dashboards Generative UI",
    description:
      "Canvas responsivo com KPIs, gráficos e tabelas sincronizados via CopilotKit AG-UI.",
    icon: LayoutDashboard,
    phase: "Fase 3",
  },
  {
    title: "HITL & Auditoria",
    description: "Aprovação humana editável antes de ações de escrita com log append-only.",
    icon: Activity,
    phase: "Fase 4",
  },
  {
    title: "Automações Multi-Etapas",
    description: "Workflows Mastra com CoAgents em tempo real, cron, webhooks e testes AIMock.",
    icon: Workflow,
    phase: "Fase 5",
  },
];

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-8 px-6 py-12">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">Fase 0 — Fundação</Badge>
          <Badge variant="outline">Next.js + Drizzle + PostgreSQL</Badge>
          <Badge variant="outline">CopilotKit + Mastra (AG-UI)</Badge>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">Tokibi Studio</h1>
        <p className="max-w-2xl text-muted-foreground">
          Plataforma self-service nativa de agentes de IA para conectar APIs, modelar DataSets
          semânticos, gerar dashboards interativos e executar operações seguras com aprovação
          humana.
        </p>
      </header>

      <div className="flex flex-col gap-3">
        <ChatGPTConnectBar />
        <StudioCopilotPanel />
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {modules.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.title}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Icon className="h-5 w-5 text-muted-foreground" />
                  <Badge variant="outline">{item.phase}</Badge>
                </div>
                <CardTitle className="pt-2">{item.title}</CardTitle>
                <CardDescription>{item.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <span className="text-xs text-muted-foreground">
                  Fundação inicializada — pronto para evolução modular.
                </span>
              </CardContent>
            </Card>
          );
        })}
      </section>
    </main>
  );
}
