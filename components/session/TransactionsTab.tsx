"use client";

import { useMemo, useState } from "react";
import type { SessionTransaction } from "@/lib/types";
import { formatInt, formatMs, formatNum, formatPct } from "@/lib/format";
import { EmptyState } from "@/components/ui";
import { TransactionTrendChart } from "@/components/charts/TransactionTrendChart";

type SortKey =
  | "name"
  | "kind"
  | "pass_count"
  | "fail_count"
  | "min_ms"
  | "avg_ms"
  | "median_ms"
  | "p90_ms"
  | "p95_ms"
  | "p99_ms"
  | "max_ms"
  | "stddev_ms"
  | "error_pct";

interface Column {
  key: SortKey;
  label: string;
  numeric?: boolean;
  title?: string;
}

const COLUMNS: Column[] = [
  { key: "name", label: "Transaction / URL" },
  { key: "pass_count", label: "Pass", numeric: true },
  { key: "fail_count", label: "Fail", numeric: true },
  { key: "min_ms", label: "Min", numeric: true },
  { key: "avg_ms", label: "Avg", numeric: true },
  { key: "median_ms", label: "Median (P50)", numeric: true },
  { key: "p90_ms", label: "P90", numeric: true },
  { key: "p95_ms", label: "P95", numeric: true },
  { key: "p99_ms", label: "P99", numeric: true },
  { key: "max_ms", label: "Max", numeric: true },
  { key: "stddev_ms", label: "StdDev", numeric: true },
  { key: "error_pct", label: "Error %", numeric: true },
];

function SortArrow({ dir }: { dir: "asc" | "desc" | null }) {
  if (!dir) return <span className="ml-1 text-ink3 opacity-40">↕</span>;
  return <span className="ml-1 text-accenttext">{dir === "asc" ? "↑" : "↓"}</span>;
}

/**
 * Tab 2 — Transactions & Endpoints Breakdown: sortable, searchable enterprise
 * grid of k6 group() transactions and HTTP endpoints. Clicking a row expands
 * an inline mini-chart of that transaction's response-time trend.
 */
export function TransactionsTab({ transactions }: { transactions: SessionTransaction[] }) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("avg_ms");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = q
      ? transactions.filter(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            (t.method ?? "").toLowerCase().includes(q) ||
            (t.url ?? "").toLowerCase().includes(q) ||
            t.kind.toLowerCase().includes(q),
        )
      : transactions;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === "string" && typeof bv === "string") return av.localeCompare(bv) * dir;
      return ((av as number) - (bv as number)) * dir;
    });
  }, [transactions, query, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          className="input w-72"
          placeholder="Search transactions, methods, URLs…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search transactions"
        />
        <span className="text-xs text-ink2">
          {filtered.length} of {transactions.length} rows
        </span>
        <span className="ml-auto text-[11px] text-ink3">Click a row to expand its response-time trend</span>
      </div>

      {filtered.length === 0 ? (
        <div className="panel">
          <EmptyState title="No transactions match your search" />
        </div>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="data-grid min-w-[1180px]">
            <thead>
              <tr>
                <th className="w-7" aria-label="Expand" />
                <th>
                  <button type="button" className="cursor-pointer hover:text-ink" onClick={() => toggleSort("kind")}>
                    Kind<SortArrow dir={sortKey === "kind" ? sortDir : null} />
                  </button>
                </th>
                <th>
                  <button type="button" className="cursor-pointer hover:text-ink" onClick={() => toggleSort("name")}>
                    Transaction / URL<SortArrow dir={sortKey === "name" ? sortDir : null} />
                  </button>
                </th>
                {COLUMNS.slice(1).map((col) => (
                  <th key={col.key} className={col.numeric ? "text-right" : undefined}>
                    <button
                      type="button"
                      className="cursor-pointer hover:text-ink"
                      onClick={() => toggleSort(col.key)}
                    >
                      {col.label}
                      <SortArrow dir={sortKey === col.key ? sortDir : null} />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((tx) => {
                const expanded = expandedId === tx.id;
                return (
                  <SessionTransactionRows
                    key={tx.id}
                    tx={tx}
                    expanded={expanded}
                    onToggle={() => setExpandedId(expanded ? null : tx.id)}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function SessionTransactionRows({
  tx,
  expanded,
  onToggle,
}: {
  tx: SessionTransaction;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr
        className={`cursor-pointer ${expanded ? "bg-accent/6" : ""}`}
        onClick={onToggle}
        aria-expanded={expanded}
      >
        <td>
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`text-ink2 transition-transform ${expanded ? "rotate-90" : ""}`}
            aria-hidden="true"
          >
            <path d="m9 6 6 6-6 6" />
          </svg>
        </td>
        <td>
          <span
            className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
              tx.kind === "GROUP"
                ? "bg-accent/12 text-accenttext"
                : "bg-panel2 text-ink2"
            }`}
            title={tx.kind === "GROUP" ? "k6 group() transaction" : "Individual HTTP endpoint"}
          >
            {tx.kind}
          </span>
        </td>
        <td>
          <div className="flex items-center gap-1.5">
            {tx.method ? (
              <span className="rounded bg-panel2 px-1.5 py-px font-mono text-[10px] font-semibold text-ink2">
                {tx.method}
              </span>
            ) : null}
            <span className="font-mono text-xs" title={tx.url ?? tx.name}>
              {tx.name}
            </span>
          </div>
        </td>
        <td className="num text-right">{formatInt(tx.pass_count)}</td>
        <td className={`num text-right ${tx.fail_count > 0 ? "text-criticaltext font-medium" : ""}`}>
          {formatInt(tx.fail_count)}
        </td>
        <td className="num text-right">{formatMs(tx.min_ms)}</td>
        <td className="num text-right font-medium">{formatMs(tx.avg_ms)}</td>
        <td className="num text-right">{formatMs(tx.median_ms)}</td>
        <td className="num text-right">{formatMs(tx.p90_ms)}</td>
        <td className="num text-right font-medium">{formatMs(tx.p95_ms)}</td>
        <td className="num text-right">{formatMs(tx.p99_ms)}</td>
        <td className="num text-right">{formatMs(tx.max_ms)}</td>
        <td className="num text-right">{formatNum(tx.stddev_ms)}</td>
        <td className={`num text-right ${tx.error_pct >= 0.5 ? "text-criticaltext font-semibold" : ""}`}>
          {formatPct(tx.error_pct)}
        </td>
      </tr>
      {expanded ? (
        <tr className="bg-panel2/60">
          <td colSpan={14} className="px-4 py-3">
            <div className="max-w-3xl">
              <div className="mb-1 text-[11px] font-semibold tracking-wide text-ink2 uppercase">
                Response time trend — {tx.name}
              </div>
              <TransactionTrendChart trend={tx.trend} />
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}