"use client";

import { useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MAX_MEMORY_LENGTH } from "@/lib/assistant-memory";

type Category = "profile" | "preference" | "project" | "other";

interface MemoryItem {
  id: string;
  category: Category;
  content: string;
  source: "assistant" | "user";
}

const CATEGORY_LABELS: Record<Category, string> = {
  profile: "Sobre mim",
  preference: "Preferência",
  project: "Projeto",
  other: "Outro",
};

const FIELD_CLASS = "h-9 rounded-md border border-border bg-background px-2.5 text-sm";

export function MemoryClient({ initialMemories }: { initialMemories: MemoryItem[] }) {
  const [memories, setMemories] = useState(initialMemories);
  const [content, setContent] = useState("");
  const [category, setCategory] = useState<Category>("preference");
  const [editing, setEditing] = useState<{ id: string; content: string } | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Envia a requisição e devolve o corpo, ou `null` quando a API recusa e o erro já está na tela. */
  async function send(url: string, method: string, body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { memory?: MemoryItem; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Não foi possível concluir. Tente de novo.");
        return null;
      }
      return data;
    } catch {
      setError("Sem conexão com o servidor. Tente de novo.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function handleAdd(event: React.FormEvent) {
    event.preventDefault();
    const data = await send("/api/memories", "POST", { content, category });
    const saved = data?.memory;
    if (!saved) return;
    setMemories((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
    setContent("");
  }

  async function handleSaveEdit() {
    if (!editing) return;
    const data = await send(`/api/memories/${editing.id}`, "PATCH", { content: editing.content });
    const saved = data?.memory;
    if (!saved) return;
    setMemories((prev) => prev.map((item) => (item.id === saved.id ? saved : item)));
    setEditing(null);
  }

  async function handleDelete(id: string) {
    if (!(await send(`/api/memories/${id}`, "DELETE"))) return;
    setMemories((prev) => prev.filter((item) => item.id !== id));
    setConfirmingId(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={(event) => void handleAdd(event)} className="flex flex-wrap gap-2">
        <input
          aria-label="Novo fato"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="Ex.: prefiro respostas curtas"
          required
          minLength={3}
          maxLength={MAX_MEMORY_LENGTH}
          className={`${FIELD_CLASS} min-w-60 flex-1`}
        />
        <select
          aria-label="Categoria"
          value={category}
          onChange={(event) => setCategory(event.target.value as Category)}
          className={FIELD_CLASS}
        >
          {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <Button type="submit" disabled={busy}>
          <Plus className="h-4 w-4" />
          Adicionar
        </Button>
      </form>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {memories.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nada guardado ainda. Adicione um fato acima ou diga ao assistente “lembre que…”.
        </p>
      ) : (
        memories.map((memory) => (
          <Card key={memory.id}>
            <CardContent className="flex flex-wrap items-center gap-3 p-3">
              <Badge variant="secondary">{CATEGORY_LABELS[memory.category]}</Badge>
              {editing?.id === memory.id ? (
                <>
                  <input
                    aria-label="Editar fato"
                    value={editing.content}
                    onChange={(event) => setEditing({ id: memory.id, content: event.target.value })}
                    maxLength={MAX_MEMORY_LENGTH}
                    className={`${FIELD_CLASS} min-w-60 flex-1`}
                  />
                  <Button size="sm" disabled={busy} onClick={() => void handleSaveEdit()}>
                    <Check className="h-4 w-4" />
                    Salvar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                    <X className="h-4 w-4" />
                    Cancelar
                  </Button>
                </>
              ) : (
                <>
                  <span className="min-w-60 flex-1 text-sm">{memory.content}</span>
                  <span className="text-xs text-muted-foreground">
                    {memory.source === "assistant" ? "Guardado no chat" : "Adicionado por você"}
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Editar"
                    onClick={() => setEditing({ id: memory.id, content: memory.content })}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  {confirmingId === memory.id ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void handleDelete(memory.id)}
                    >
                      Apagar mesmo
                    </Button>
                  ) : (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Apagar"
                      onClick={() => setConfirmingId(memory.id)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
