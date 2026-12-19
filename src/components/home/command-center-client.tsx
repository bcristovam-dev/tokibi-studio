"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  Bell,
  CheckCircle2,
  Cpu,
  Database,
  LayoutDashboard,
  Loader2,
  Rocket,
  ShieldCheck,
  Sparkles,
  Workflow,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { StudioBlueprint } from "@/server/templates/blueprints";

export interface CommandCenterProps {
  stats: {
    connections: number;
    datasets: number;
    dashboards: number;
    automations: number;
    activeAutomations: number;
  };
  llmProvider: string;
  llmModel: string;
  recentAudits: Array<{
    id: string;
    action: string;
    actorType: string;
    hitlStatus: string;
    createdAt: string;
  }>;
  recentAutomations: Array<{
    id: string;
    name: string;
    triggerType: string;
    stepsCount: number;
    isActive: boolean;
  }>;
  blueprints: StudioBlueprint[];
}

const PROVIDER_PILLS = [
  { id: "gemini", label: "Gemini 2.5", badge: "Google AI" },
  { id: "chatgpt_oauth", label: "ChatGPT OAuth", badge: "Assinatura" },
  { id: "openai", label: "OpenAI API", badge: "GPT-4o" },
  { id: "openrouter", label: "OpenRouter", badge: "Claude / Multi" },
  { id: "aimock", label: "AIMock", badge: "Offline" },
];

export function CommandCenterClient({
  stats,
  llmProvider,
  llmModel,
  recentAudits,
  recentAutomations,
  blueprints,
}: CommandCenterProps) {
  const router = useRouter();
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [installMsg, setInstallMsg] = useState<string | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);

  async function handleInstallBlueprint(blueprintId: StudioBlueprint["id"]) {
    setInstallingId(blueprintId);
    setInstallMsg(null);
    setInstallError(null);
    try {
      const res = await fetch("/api/templates/install", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blueprintId }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setInstallError(data.error ?? "Não foi possível instalar o template.");
        return;
      }
      setInstallMsg("Template instalado! API, DataSet, Dashboard e Automação criados com sucesso.");
      router.refresh();
    } catch {
      setInstallError("Erro de rede ao instalar template.");
    } finally {
      setInstallingId(null);
    }
  }

  const activeModuleCards = [
    {
      title: "API Studio",
      subtitle: "Proxy Anti-SSRF + Cofre",
      value: stats.connections,
      metricLabel: "Conexões",
      status: "Online",
      dotClass: "bg-emerald-500",
      iconBg: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
      icon: ShieldCheck,
      href: "/api-studio",
    },
    {
      title: "DataSets",
      subtitle: "Camada Semântica + TTL",
      value: stats.datasets,
      metricLabel: "Bases Ativas",
      status: "Online",
      dotClass: "bg-emerald-500",
      iconBg: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
      icon: Database,
      href: "/datasets",
    },
    {
      title: "Dashboards",
      subtitle: "Generative UI + AG-UI",
      value: stats.dashboards,
      metricLabel: "Painéis",
      status: "Sync",
      dotClass: "bg-violet-500",
      iconBg: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
      icon: LayoutDashboard,
      href: "/dashboards",
    },
    {
      title: "Automações",
      subtitle: "CoAgents + Cron + Notify",
      value: stats.automations,
      metricLabel: `${stats.activeAutomations} ativas`,
      status: stats.activeAutomations > 0 ? "Ativo" : "Standby",
      dotClass: stats.activeAutomations > 0 ? "bg-emerald-500" : "bg-amber-500",
      iconBg: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
      icon: Workflow,
      href: "/automations",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Faixa de Módulos Ativos (inspirado no Print 2 — Active Agents) */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {activeModuleCards.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.title} href={item.href} className="group">
              <Card className="h-full rounded-2xl transition-all group-hover:-translate-y-0.5 group-hover:border-indigo-500/40 group-hover:shadow-md">
                <CardContent className="flex flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${item.iconBg}`}>
                        <Icon className="h-4.5 w-4.5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-foreground">{item.title}</p>
                        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span className={`h-1.5 w-1.5 rounded-full ${item.dotClass}`} />
                          {item.status}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                  </div>

                  <div className="flex items-end justify-between border-t border-border/60 pt-2.5">
                    <div>
                      <p className="text-[11px] text-muted-foreground">{item.metricLabel}</p>
                      <p className="text-2xl font-bold tracking-tight text-foreground">
                        {item.value}
                      </p>
                    </div>
                    <span className="text-[11px] text-muted-foreground">{item.subtitle}</span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </section>

      {/* Grid Central: Automation Hub Visual + Realtime Activity Feed (inspirado no Print 2) */}
      <section className="grid gap-4 lg:grid-cols-12">
        <Card className="rounded-2xl lg:col-span-7">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Zap className="h-4 w-4 text-indigo-500" />
                  Automation Hub
                </CardTitle>
                <CardDescription className="text-xs">
                  Pipeline visual de orquestração Mastra: Gatilho → DataSet → IA → Notificação.
                </CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href="/automations">Gerenciar</Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {/* Fluxo visual horizontal com setas */}
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-border/80 bg-muted/30 p-3 sm:grid-cols-4">
              {[
                { label: "Gatilho", sub: "Manual / Cron / Webhook", icon: Zap, color: "text-emerald-600" },
                { label: "DataSet", sub: "Cache TTL + Fórmulas", icon: Database, color: "text-sky-600" },
                { label: "Agente IA", sub: llmModel, icon: Sparkles, color: "text-indigo-600" },
                { label: "Ação / Alerta", sub: "HITL / Discord / Slack", icon: Bell, color: "text-amber-600" },
              ].map((node) => {
                const NodeIcon = node.icon;
                return (
                  <div
                    key={node.label}
                    className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2.5 shadow-2xs"
                  >
                    <div className="flex items-center gap-1.5">
                      <NodeIcon className={`h-3.5 w-3.5 ${node.color}`} />
                      <span className="text-xs font-semibold text-foreground">{node.label}</span>
                    </div>
                    <span className="truncate text-[10px] text-muted-foreground">{node.sub}</span>
                  </div>
                );
              })}
            </div>

            {/* Workflow Overview */}
            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold text-muted-foreground">Workflows Recentes</p>
              {recentAutomations.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nenhuma automação criada ainda. Instale um template abaixo ou crie em /automations.
                </p>
              ) : (
                recentAutomations.map((auto) => (
                  <div
                    key={auto.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 overflow-hidden">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          auto.isActive ? "bg-emerald-500" : "bg-muted-foreground"
                        }`}
                      />
                      <span className="truncate font-medium text-foreground">{auto.name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px]">
                        {auto.triggerType}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        {auto.stepsCount} etapas
                      </Badge>
                    </div>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        {/* Realtime Activity Feed (Print 2) */}
        <Card className="rounded-2xl lg:col-span-5">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Activity className="h-4 w-4 text-emerald-500" />
                  Atividade Recente
                </CardTitle>
                <CardDescription className="text-xs">
                  Trilha append-only de execuções HITL e automações.
                </CardDescription>
              </div>
              <Badge variant="outline" className="gap-1 text-[10px]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Live
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {recentAudits.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                Nenhum evento de auditoria registrado ainda neste workspace.
              </p>
            ) : (
              recentAudits.map((log) => (
                <div
                  key={log.id}
                  className="flex items-start justify-between gap-2 rounded-lg border border-border/80 bg-muted/20 px-3 py-2 text-xs"
                >
                  <div className="overflow-hidden">
                    <p className="truncate font-medium text-foreground">{log.action}</p>
                    <p className="text-[10px] text-muted-foreground">
                      ator: {log.actorType} · {new Date(log.createdAt).toLocaleString("pt-BR")}
                    </p>
                  </div>
                  <Badge variant="secondary" className="shrink-0 text-[10px]">
                    {log.hitlStatus}
                  </Badge>
                </div>
              ))
            )}
            <Button asChild size="sm" variant="ghost" className="mt-1 w-full text-xs">
              <Link href="/audit">Ver trilha completa de auditoria</Link>
            </Button>
          </CardContent>
        </Card>
      </section>

      {/* Faixa de Provedores de IA (inspirado no Print 1 — Official Bots) */}
      <Card className="rounded-2xl">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Cpu className="h-4 w-4 text-indigo-500" />
                Provedores de IA Conectáveis
              </CardTitle>
              <CardDescription className="text-xs">
                Provedor ativo neste workspace:{" "}
                <strong className="text-foreground">{llmProvider}</strong> ({llmModel}).
              </CardDescription>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/settings">Configurar em /settings</Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {PROVIDER_PILLS.map((pill) => {
            const isActive = llmProvider === pill.id;
            return (
              <Link
                key={pill.id}
                href="/settings"
                className={`flex flex-col gap-1 rounded-xl border p-3 transition-colors ${
                  isActive
                    ? "border-indigo-500 bg-indigo-500/10"
                    : "border-border hover:bg-muted/50"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-foreground">{pill.label}</span>
                  {isActive ? (
                    <Badge variant="default" className="text-[9px]">
                      Ativo
                    </Badge>
                  ) : null}
                </div>
                <span className="text-[11px] text-muted-foreground">{pill.badge}</span>
              </Link>
            );
          })}
        </CardContent>
      </Card>

      {/* Galeria de Templates em 1 Clique (Fase 9.3 + Print 1 Create/Explore) */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Rocket className="h-4 w-4 text-indigo-500" />
              Templates Prontos (Instalação em 1 Clique)
            </h2>
            <p className="text-xs text-muted-foreground">
              Instale API + DataSet semântico + Dashboard com widgets + Automação de uma só vez.
            </p>
          </div>
        </div>

        {installMsg ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {installMsg}
            </span>
            <Button asChild size="sm" variant="outline" className="h-7 text-xs">
              <Link href="/dashboards">Abrir Dashboards</Link>
            </Button>
          </div>
        ) : null}

        {installError ? (
          <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {installError}
          </p>
        ) : null}

        <div className="grid gap-4 md:grid-cols-3">
          {blueprints.map((bp) => {
            const busy = installingId === bp.id;
            return (
              <Card key={bp.id} className="flex flex-col justify-between rounded-2xl">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary" className="text-[10px]">
                      {bp.category}
                    </Badge>
                    <span className={`h-2.5 w-10 rounded-full bg-gradient-to-r ${bp.accent}`} />
                  </div>
                  <CardTitle className="pt-1 text-sm">{bp.title}</CardTitle>
                  <CardDescription className="text-xs">{bp.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex flex-wrap gap-1">
                    {bp.includes.map((inc) => (
                      <Badge key={inc} variant="outline" className="text-[10px]">
                        {inc}
                      </Badge>
                    ))}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={installingId !== null}
                    onClick={() => void handleInstallBlueprint(bp.id)}
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Rocket className="h-3.5 w-3.5" />
                    )}
                    {busy ? "Instalando..." : "Instalar em 1 Clique"}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
