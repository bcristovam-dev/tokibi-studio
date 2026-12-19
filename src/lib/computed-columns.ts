import type { ComputedColumnDefinition } from "@/types/database";

type Token =
  | { type: "number"; value: number }
  | { type: "ident"; value: string }
  | { type: "op"; value: "+" | "-" | "*" | "/" }
  | { type: "lparen" }
  | { type: "rparen" };

/**
 * Tokeniza uma expressão aritmética simples sem usar `eval` ou `new Function`.
 * @param expr Expressão matemática (ex: `preco * quantidade` ou `(total - desconto) / 100`).
 * @returns Lista de tokens ou `null` se houver caractere inválido.
 */
function tokenizeExpression(expr: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;

  // Percorre os caracteres da expressão da esquerda para a direita até o fim ou encontrar símbolo inválido.
  while (i < expr.length) {
    const ch = expr[i];
    if (!ch || /\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (ch === "+" || ch === "-" || ch === "*" || ch === "/") {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }

    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i += 1;
      continue;
    }

    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i += 1;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let numStr = "";
      while (i < expr.length && /[0-9.]/.test(expr[i] ?? "")) {
        numStr += expr[i];
        i += 1;
      }
      const parsed = Number(numStr);
      if (!Number.isFinite(parsed)) return null;
      tokens.push({ type: "number", value: parsed });
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      let ident = "";
      while (i < expr.length && /[A-Za-z0-9_.]/.test(expr[i] ?? "")) {
        ident += expr[i];
        i += 1;
      }
      tokens.push({ type: "ident", value: ident });
      continue;
    }

    return null;
  }

  return tokens;
}

/**
 * Avalia uma expressão aritmética segura usando parser descendente recursivo
 * com precedência padrão (`*`, `/` antes de `+`, `-` e suporte a parênteses).
 * @param expression Expressão aritmética definida na coluna calculada.
 * @param row Linha tabular de onde os valores numéricos de referência serão lidos.
 * @returns Resultado numérico arredondado em 4 casas decimais, ou `null` se inválido/divisão por zero.
 */
export function evaluateSafeArithmetic(
  expression: string,
  row: Record<string, unknown>,
): number | null {
  const tokens = tokenizeExpression(expression);
  if (!tokens || tokens.length === 0) return null;
  const tokenList = tokens;

  let pos = 0;

  function parseExpression(): number | null {
    let left = parseTerm();
    if (left === null) return null;

    while (pos < tokenList.length) {
      const tok = tokenList[pos];
      if (!tok || tok.type !== "op" || (tok.value !== "+" && tok.value !== "-")) break;
      pos += 1;
      const right = parseTerm();
      if (right === null) return null;
      left = tok.value === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number | null {
    let left = parseFactor();
    if (left === null) return null;

    while (pos < tokenList.length) {
      const tok = tokenList[pos];
      if (!tok || tok.type !== "op" || (tok.value !== "*" && tok.value !== "/")) break;
      pos += 1;
      const right = parseFactor();
      if (right === null) return null;
      if (tok.value === "/") {
        if (right === 0) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor(): number | null {
    const tok = tokenList[pos];
    if (!tok) return null;

    if (tok.type === "op" && tok.value === "-") {
      pos += 1;
      const val = parseFactor();
      return val === null ? null : -val;
    }

    if (tok.type === "number") {
      pos += 1;
      return tok.value;
    }

    if (tok.type === "ident") {
      pos += 1;
      const rawVal = row[tok.value];
      const num = typeof rawVal === "number" ? rawVal : Number(rawVal);
      return Number.isFinite(num) ? num : null;
    }

    if (tok.type === "lparen") {
      pos += 1;
      const inner = parseExpression();
      const close = tokenList[pos];
      if (inner === null || !close || close.type !== "rparen") return null;
      pos += 1;
      return inner;
    }

    return null;
  }

  const result = parseExpression();
  if (result === null || pos !== tokenList.length || !Number.isFinite(result)) {
    return null;
  }
  return Math.round(result * 10_000) / 10_000;
}

/**
 * Aplica todas as colunas calculadas configuradas na camada semântica a cada linha do DataSet.
 * @param rows Linhas tabulares extraídas da API externa.
 * @param computedColumns Definições de colunas calculadas da camada semântica.
 * @returns Novo array de linhas enriquecidas com as colunas calculadas.
 */
export function applyComputedColumns(
  rows: Array<Record<string, unknown>>,
  computedColumns?: ComputedColumnDefinition[],
): Array<Record<string, unknown>> {
  if (!computedColumns || computedColumns.length === 0) return rows;

  return rows.map((row) => {
    const enriched: Record<string, unknown> = { ...row };
    // Avalia cada coluna calculada sequencialmente, permitindo que uma coluna referencie a anterior.
    for (const col of computedColumns) {
      if (!col.key.trim() || !col.expression.trim()) continue;
      enriched[col.key.trim()] = evaluateSafeArithmetic(col.expression, enriched);
    }
    return enriched;
  });
}
