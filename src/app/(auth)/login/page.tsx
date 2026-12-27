"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock, Sparkles, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [email, setEmail] = useState(
    process.env.NODE_ENV === "development" ? "dev@tokibi.studio" : "",
  );
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
    const body =
      mode === "login"
        ? { email, password }
        : { name, email, password, workspaceName: workspaceName || undefined };

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Não foi possível autenticar.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Erro de rede ao conectar com o servidor.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <div className="mb-6 flex flex-col items-center gap-2 text-center">
        <Badge variant="secondary" className="gap-1">
          <Sparkles className="h-3 w-3" />
          Tokibi Studio
        </Badge>
        <h1 className="text-2xl font-bold tracking-tight">
          {mode === "login" ? "Entrar no seu Workspace" : "Criar conta e Workspace"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Isolamento multi-tenant para APIs, DataSets, Dashboards e Agentes.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={mode === "login" ? "default" : "outline"}
              className="flex-1"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
            >
              <Lock className="h-3.5 w-3.5" />
              Entrar
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === "register" ? "default" : "outline"}
              className="flex-1"
              onClick={() => {
                setMode("register");
                setEmail("");
                setPassword("");
                setError(null);
              }}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Criar conta
            </Button>
          </div>
          <CardTitle className="pt-2">
            {mode === "login" ? "Acesse sua conta" : "Novo usuário"}
          </CardTitle>
          <CardDescription>
            {mode === "login"
              ? process.env.NODE_ENV === "development"
                ? "Conta demo local: dev@tokibi.studio / tokibi123"
                : "Entre com seu e-mail e senha."
              : "Um workspace exclusivo será criado automaticamente para você."}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
            {mode === "register" ? (
              <>
                <div className="flex flex-col gap-1">
                  <label htmlFor="name" className="text-xs font-medium">
                    Nome
                  </label>
                  <input
                    id="name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Seu nome"
                    className="h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="workspaceName" className="text-xs font-medium">
                    Nome do Workspace (opcional)
                  </label>
                  <input
                    id="workspaceName"
                    type="text"
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                    placeholder="Ex: Time de Produto"
                    className="h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>
              </>
            ) : null}

            <div className="flex flex-col gap-1">
              <label htmlFor="email" className="text-xs font-medium">
                E-mail
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@empresa.com"
                className="h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="password" className="text-xs font-medium">
                Senha
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                className="h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>

            {error ? <p className="text-xs text-destructive">{error}</p> : null}

            <Button type="submit" disabled={loading} className="mt-2 w-full">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {mode === "login" ? "Entrar" : "Criar conta e workspace"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
