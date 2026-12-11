"use client";

import { useState, type ReactNode } from "react";

// ---------------------------------------------------------------------------
// Legend chips — mirror the mark (line swatch for lines/areas, rect for bars)
// so identity is never color-alone.
// ---------------------------------------------------------------------------

export interface LegendItem {
  label: string;
  color: string;
  kind?: "line" | "area" | "rect";
}

export function LegendChips({ items }: { items: LegendItem[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {items.map((item) => (
        <span key={item.label} className="inline-flex items-center gap-1.5 text-xs text-ink2">
          {item.kind === "rect" ? (
            <span className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: item.color }} aria-hidden="true" />
          ) : (
            <span className="inline-block h-0.5 w-3.5 rounded-full" style={{ background: item.color }} aria-hidden="true" />
          )}
          {item.label}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ChartPanel — titled panel with a Chart | Table view toggle. The table view
// is the accessible twin of every chart (tooltips enhance, never gate) and
// the relief for light-mode sub-3:1 categorical contrasts. While `loading`,
// the previous render is held at reduced opacity — no skeleton flash.
// ---------------------------------------------------------------------------

export interface ChartTable {
  columns: string[];
  rows: (string | number | null)[][];
}

export function ChartPanel({
  title,
  subtitle,
  legend,
  actions,
  chart,
  table,
  loading = false,
  bodyClassName = "",
}: {
  title: string;
  subtitle?: string;
  legend?: ReactNode;
  actions?: ReactNode;
  chart: ReactNode;
  table?: ChartTable;
  loading?: boolean;
  bodyClassName?: string;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");

  return (
    <section className="panel flex flex-col">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-hairline px-3 py-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-ink">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-xs text-ink2">{subtitle}</p> : null}
        </div>
        <div className="flex items-center gap-2">
          {actions}
          {table ? (
            <div className="segmented" role="group" aria-label={`${title} view`}>
              <button type="button" onClick={() => setView("chart")} aria-pressed={view === "chart"}>
                Chart
              </button>
              <button type="button" onClick={() => setView("table")} aria-pressed={view === "table"}>
                Table
              </button>
            </div>
          ) : null}
        </div>
      </header>

      {legend ? <div className="border-b border-hairline px-3 py-1.5">{legend}</div> : null}

      <div
        className={`px-2 py-2 transition-opacity ${loading ? "opacity-40" : "opacity-100"} ${bodyClassName}`}
        aria-busy={loading || undefined}
      >
        {view === "chart" || !table ? (
          chart
        ) : (
          <div className="max-h-72 overflow-auto">
            <table className="data-grid">
              <thead>
                <tr>
                  {table.columns.map((col) => (
                    <th key={col} className="num whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td key={ci} className="num whitespace-nowrap">
                        {cell === null ? "—" : cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}