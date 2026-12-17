"use client";

import { useMemo, useState } from "react";
import { ArrowUpDown, Download, Search, Zap } from "lucide-react";
import {
  ApprovalCard,
  type WriteConnectionSummary,
} from "@/components/hitl/approval-card";
import { Button } from "@/components/ui/button";
import type { DataRow } from "@/lib/dashboard-analytics";
import { buildCsvFromRows } from "@/lib/workspace-vars";
import type { WidgetConfig } from "@/types/database";

interface DataTableWidgetProps {
  rows: DataRow[];
  config: WidgetConfig;
  writeConnections?: WriteConnectionSummary[];
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (typeof obj.name === "string") return obj.name;
    if (typeof obj.city === "string") return obj.city;
    return JSON.stringify(value);
  }
  return String(value);
}

export function DataTableWidget({ rows, config, writeConnections = [] }: DataTableWidgetProps) {
  const [search, setSearch] = useState("");
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [selectedActionRow, setSelectedActionRow] = useState<DataRow | null>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string>(
    writeConnections[0]?.id ?? "",
  );

  const columns = useMemo(() => {
    if (config.columns && config.columns.length > 0) return config.columns;
    const first = rows[0];
    return first ? Object.keys(first).slice(0, 6) : [];
  }, [rows, config.columns]);

  const displayedRows = useMemo(() => {
    let list = rows;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((row) =>
        columns.some((col) => formatCellValue(row[col]).toLowerCase().includes(q)),
      );
    }
    if (sortCol) {
      list = [...list].sort((a, b) => {
        const va = a[sortCol];
        const vb = b[sortCol];
        const cmp =
          typeof va === "number" && typeof vb === "number"
            ? va - vb
            : formatCellValue(va).localeCompare(formatCellValue(vb));
        return sortAsc ? cmp : -cmp;
      });
    }
    return list.slice(0, 50);
  }, [rows, columns, search, sortCol, sortAsc]);

  if (columns.length === 0) {
    return <p className="py-6 text-center text-xs text-muted-foreground">Sem dados tabulares.</p>;
  }

  const activeWriteConn =
    writeConnections.find((c) => c.id === selectedConnectionId) ?? writeConnections[0] ?? null;

  function handleExportCsv() {
    const csv = buildCsvFromRows(displayedRows, columns);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `tokibi-tabela-${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-40">
          <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar nesta tabela..."
            className="h-8 w-full rounded-md border border-border bg-background pr-3 pl-8 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 px-2.5 text-xs"
          title="Exportar linhas filtradas para CSV (Excel UTF-8)"
          onClick={handleExportCsv}
        >
          <Download className="h-3.5 w-3.5" />
          CSV
        </Button>
        {writeConnections.length > 0 ? (
          <select
            value={activeWriteConn?.id ?? ""}
            onChange={(e) => setSelectedConnectionId(e.target.value)}
            title="Endpoint de escrita (HITL) acionado nos botões da tabela"
            className="h-8 rounded-md border border-border bg-background px-2 text-xs"
          >
            {writeConnections.map((conn) => (
              <option key={conn.id} value={conn.id}>
                ⚡ {conn.method} {conn.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {selectedActionRow && activeWriteConn ? (
        <ApprovalCard
          connection={activeWriteConn}
          initialBody={selectedActionRow}
          actorType="user"
          onCancel={() => setSelectedActionRow(null)}
        />
      ) : null}

      <div className="max-h-72 overflow-auto rounded-md border border-border">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs">
            <tr>
              {columns.map((col) => (
                <th key={col} className="border-b border-border px-3 py-2 font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      if (sortCol === col) setSortAsc((v) => !v);
                      else {
                        setSortCol(col);
                        setSortAsc(true);
                      }
                    }}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    {col}
                    <ArrowUpDown className="h-3 w-3 opacity-60" />
                  </button>
                </th>
              ))}
              {activeWriteConn ? (
                <th className="border-b border-border px-3 py-2 text-right font-medium">
                  Ação HITL
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {displayedRows.map((row, idx) => (
              <tr key={idx} className="border-b border-border last:border-0 hover:bg-muted/30">
                {columns.map((col) => (
                  <td key={col} className="max-w-48 truncate px-3 py-1.5">
                    {formatCellValue(row[col])}
                  </td>
                ))}
                {activeWriteConn ? (
                  <td className="px-3 py-1.5 text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => setSelectedActionRow(row)}
                    >
                      <Zap className="h-3 w-3 text-amber-600" />
                      Executar
                    </Button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
