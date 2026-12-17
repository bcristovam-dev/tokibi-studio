import type { DatasetSemanticColumn, DatasetSemanticLayer } from "@/types/database";

const KNOWN_LABELS_PT: Record<string, { label: string; description: string; type?: DatasetSemanticColumn["semanticType"]; unit?: string }> = {
  id: { label: "ID", description: "Identificador único do registro.", type: "id" },
  name: { label: "Nome", description: "Nome principal da entidade ou pessoa.", type: "dimension" },
  username: { label: "Usuário", description: "Identificador de login ou apelido.", type: "dimension" },
  email: { label: "E-mail", description: "Endereço de e-mail de contato.", type: "dimension" },
  phone: { label: "Telefone", description: "Número de telefone de contato.", type: "dimension" },
  website: { label: "Website", description: "Endereço web ou domínio associado.", type: "dimension" },
  company: { label: "Empresa", description: "Organização ou empresa vinculada.", type: "dimension" },
  address: { label: "Endereço", description: "Dados de localização e endereço.", type: "dimension" },
  city: { label: "Cidade", description: "Cidade de referência do registro.", type: "dimension" },
  status: { label: "Status", description: "Estado atual no fluxo operacional.", type: "dimension" },
  title: { label: "Título", description: "Título ou assunto principal.", type: "dimension" },
  price: { label: "Preço", description: "Valor monetário unitário.", type: "metric", unit: "BRL" },
  amount: { label: "Valor", description: "Montante financeiro total.", type: "metric", unit: "BRL" },
  total: { label: "Total", description: "Valor total consolidado.", type: "metric", unit: "BRL" },
  revenue: { label: "Receita", description: "Receita gerada no período.", type: "metric", unit: "BRL" },
  quantity: { label: "Quantidade", description: "Contagem numérica de itens.", type: "metric" },
  count: { label: "Contagem", description: "Total de ocorrências.", type: "metric" },
  created_at: { label: "Criado em", description: "Data e hora de criação do registro.", type: "date" },
  updated_at: { label: "Atualizado em", description: "Data da última atualização.", type: "date" },
  date: { label: "Data", description: "Data de referência do evento.", type: "date" },
};

function humanizeColumnKey(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function inferSemanticType(
  key: string,
  sampleValue: unknown,
): { semanticType: DatasetSemanticColumn["semanticType"]; unit?: string } {
  const lower = key.toLowerCase();

  if (lower === "id" || lower.endsWith("_id") || lower.endsWith("id")) {
    return { semanticType: "id" };
  }
  if (lower.includes("date") || lower.endsWith("_at") || lower.includes("timestamp")) {
    return { semanticType: "date" };
  }
  if (
    lower.includes("price") ||
    lower.includes("amount") ||
    lower.includes("revenue") ||
    lower.includes("cost") ||
    lower.includes("valor") ||
    lower.includes("preco")
  ) {
    return { semanticType: "metric", unit: "BRL" };
  }
  if (typeof sampleValue === "number") {
    return { semanticType: "metric" };
  }
  return { semanticType: "dimension" };
}

export function suggestSemanticLayerHeuristic(
  datasetName: string,
  rows: Array<Record<string, unknown>>,
): DatasetSemanticLayer {
  const firstRow = rows[0] ?? {};
  const keys = Object.keys(firstRow).slice(0, 25);

  const columns: DatasetSemanticColumn[] = keys.map((key) => {
    const known = KNOWN_LABELS_PT[key.toLowerCase()];
    if (known) {
      return {
        sourceKey: key,
        displayName: known.label,
        description: known.description,
        semanticType: known.type ?? "dimension",
        unit: known.unit,
      };
    }

    const sampleValue = firstRow[key];
    const inferred = inferSemanticType(key, sampleValue);
    const displayName = humanizeColumnKey(key);

    return {
      sourceKey: key,
      displayName,
      description: `Campo "${displayName}" extraído do DataSet ${datasetName}.`,
      semanticType: inferred.semanticType,
      unit: inferred.unit,
    };
  });

  const metricNames = columns
    .filter((c) => c.semanticType === "metric")
    .map((c) => c.displayName);
  const dimensionNames = columns
    .filter((c) => c.semanticType === "dimension")
    .slice(0, 4)
    .map((c) => c.displayName);

  const businessSummary = `Base tabular "${datasetName}" com ${rows.length} registro(s) analisados.${
    dimensionNames.length > 0 ? ` Principais dimensões: ${dimensionNames.join(", ")}.` : ""
  }${metricNames.length > 0 ? ` Métricas numéricas: ${metricNames.join(", ")}.` : ""}`;

  return {
    businessSummary,
    columns,
  };
}

export async function suggestSemanticLayerWithAI(
  datasetName: string,
  rows: Array<Record<string, unknown>>,
): Promise<{ semanticLayer: DatasetSemanticLayer; source: "llm" | "heuristic" }> {
  const heuristic = suggestSemanticLayerHeuristic(datasetName, rows);
  const llmBaseUrl = process.env.LLM_BASE_URL?.trim();
  const llmApiKey = process.env.LLM_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim();

  if (!llmBaseUrl || rows.length === 0) {
    return { semanticLayer: heuristic, source: "heuristic" };
  }

  try {
    const sample = rows.slice(0, 3);
    const response = await fetch(`${llmBaseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${llmApiKey || "aimock-semantic-key"}`,
      },
      body: JSON.stringify({
        model: process.env.LLM_MODEL || "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content:
              'Você é um engenheiro de dados. Responda APENAS um JSON válido no formato {"businessSummary":"...","columns":[{"sourceKey":"...","displayName":"...","description":"...","semanticType":"dimension|metric|date|id"}]}. Use português do Brasil.',
          },
          {
            role: "user",
            content: `DataSet: ${datasetName}\nAmostra JSON:\n${JSON.stringify(sample).slice(0, 2000)}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      return { semanticLayer: heuristic, source: "heuristic" };
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    const content = json.choices?.[0]?.message?.content?.trim();
    if (!content) {
      return { semanticLayer: heuristic, source: "heuristic" };
    }

    const cleaned = content.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned) as Partial<DatasetSemanticLayer>;

    if (
      typeof parsed.businessSummary === "string" &&
      Array.isArray(parsed.columns) &&
      parsed.columns.length > 0
    ) {
      return {
        semanticLayer: {
          businessSummary: parsed.businessSummary,
          columns: parsed.columns.map((c: Partial<DatasetSemanticColumn>) => ({
            sourceKey: String(c.sourceKey ?? ""),
            displayName: String(c.displayName ?? c.sourceKey ?? ""),
            description: String(c.description ?? ""),
            semanticType:
              c.semanticType === "metric" ||
              c.semanticType === "date" ||
              c.semanticType === "id"
                ? c.semanticType
                : "dimension",
            unit: typeof c.unit === "string" ? c.unit : undefined,
          })),
        },
        source: "llm",
      };
    }
  } catch {
    // Fallback determinístico silencioso
  }

  return { semanticLayer: heuristic, source: "heuristic" };
}
