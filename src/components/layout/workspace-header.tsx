"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Brain,
  Building2,
  Database,
  Home,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  ShieldCheck,
  User as UserIcon,
  Workflow,
} from "lucide-react";
import { GlobalCopilotShell } from "@/components/copilot/global-copilot-shell";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  role: string;
}

interface WorkspaceHeaderProps {
  user: {
    name: string;
    email: string;
  };
  activeWorkspace: WorkspaceSummary;
  workspaces: WorkspaceSummary[];
}

const NAV_ITEMS = [
  { href: "/", label: "Início", icon: Home },
  { href: "/api-studio", label: "API Studio", icon: ShieldCheck },
  { href: "/datasets", label: "DataSets", icon: Database },
  { href: "/dashboards", label: "Dashboards", icon: LayoutDashboard },
  { href: "/audit", label: "HITL & Auditoria", icon: Activity },
  { href: "/automations", label: "Automações", icon: Workflow },
  { href: "/memory", label: "Memória", icon: Brain },
  { href: "/settings", label: "Configurações", icon: Settings },
];

export function WorkspaceHeader({ user, activeWorkspace, workspaces }: WorkspaceHeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSwitch(workspaceId: string) {
    if (workspaceId === activeWorkspace.id) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Não foi possível trocar de workspace.");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateWorkspace(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim() }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "Erro ao criar workspace.");
        return;
      }
      setNewName("");
      setCreating(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-card px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Building2 className="h-4 w-4 text-primary" />
          <label htmlFor="workspace-switcher" className="text-xs font-medium text-muted-foreground">
            Workspace:
          </label>
          <select
            id="workspace-switcher"
            value={activeWorkspace.id}
            disabled={busy}
            onChange={(e) => void handleSwitch(e.target.value)}
            className="h-8 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {workspaces.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name} ({ws.slug})
              </option>
            ))}
          </select>
          <Badge variant="outline">{activeWorkspace.role}</Badge>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => setCreating((v) => !v)}
          >
            <Plus className="h-3.5 w-3.5" />
            Novo
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <UserIcon className="h-3.5 w-3.5" />
            {user.name} ({user.email})
          </span>
          <ThemeToggle />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void handleLogout()}
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair
          </Button>
        </div>
      </div>

      {/* Navegação Global entre todos os módulos */}
      <nav aria-label="Navegação principal" className="flex flex-wrap items-center gap-1 border-t border-border pt-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Button
              key={item.href}
              asChild
              size="sm"
              variant={isActive ? "default" : "ghost"}
              className="h-8 text-xs"
            >
              <Link href={item.href}>
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </Link>
            </Button>
          );
        })}
      </nav>

      {creating ? (
        <form
          onSubmit={(e) => void handleCreateWorkspace(e)}
          className="flex flex-wrap items-center gap-2 border-t border-border pt-2"
        >
          <input
            type="text"
            required
            minLength={2}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nome do novo workspace..."
            className="h-8 flex-1 min-w-48 rounded-md border border-border bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <Button type="submit" size="sm" disabled={busy}>
            Criar
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setCreating(false);
              setNewName("");
            }}
          >
            Cancelar
          </Button>
        </form>
      ) : null}

      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      <GlobalCopilotShell activeWorkspaceSlug={activeWorkspace.slug} />
    </div>
  );
}
