"use client";

import { useMemo, useState } from "react";
import { ArrowUpDown, Search } from "lucide-react";
import type { DataRow } from "@/lib/dashboard-analytics";
import type { WidgetConfig } from "@/types/database";

interface DataTableWidgetProps {
  rows: DataRow[];
  config: WidgetConfig;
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

export function DataTableWidget({ rows, config }: DataTableWidgetProps) {
  const [search, setSearch] = useState("");
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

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

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filtrar nesta tabela..."
          className="h-8 w-full rounded-md border border-border bg-background pr-3 pl-8 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>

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
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
