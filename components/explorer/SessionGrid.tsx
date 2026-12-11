"use client";

import type { TestSession } from "@/lib/types";
import {
  formatDateTime,
  formatDuration,
  formatInt,
  formatMs,
  formatNum,
  formatPct,
} from "@/lib/format";
import { EmptyState, StatusPill } from "@/components/ui";

export const MAX_COMPARE = 4;

function errorTone(pct: number): string {
  if (pct >= 0.5) return "text-criticaltext font-semibold";
  if (pct >= 0.1) return "text-warningtext";
  return "text-ink";
}

/**
 * Load Sessions History Grid — ordered by execution date DESC, multi-select
 * checkboxes for the Regression Comparison Report (2-4 sessions).
 */
export function SessionGrid({
  sessions,
  selectedIds,
  onToggleSelect,
  onOpen,
}: {
  sessions: TestSession[];
  selectedIds: number[];
  onToggleSelect: (id: number) => void;
  onOpen: (id: number) => void;
}) {
  if (sessions.length === 0) {
    return (
      <div className="panel">
        <EmptyState
          title="No sessions match the current filters"
          hint="Widen the date range, clear the status/build-tag filter, or pick another load test."
        />
      </div>
    );
  }

  return (
    <div className="panel overflow-x-auto">
      <table className="data-grid min-w-[1280px]">
        <thead>
          <tr>
            <th className="w-8" aria-label="Select" />
            <th>Session / Build Tag</th>
            <th>Status</th>
            <th className="text-right">Execution Start</th>
            <th className="text-right">Duration</th>
            <th className="text-right" title="Load profile: peak virtual users">
              Peak VUs
            </th>
            <th className="text-right">Total Requests</th>
            <th className="text-right">Hits/s</th>
            <th className="text-right">Avg RT</th>
            <th className="text-right">P90 RT</th>
            <th className="text-right">P95 RT</th>
            <th className="text-right">P99 RT</th>
            <th className="text-right">Error Rate</th>
            <th className="text-right" title="Average received bandwidth">
              MB/s
            </th>
            <th>SLA Verdict</th>
          </tr>
        </thead>
        <tbody>
          {sessions.map((s) => {
            const selected = selectedIds.includes(s.id);
            const isBaseline = selected && selectedIds[0] === s.id;
            const selectDisabled = !selected && selectedIds.length >= MAX_COMPARE;
            const mbps = s.duration_seconds > 0 ? s.received_mb / s.duration_seconds : 0;
            return (
              <tr
                key={s.id}
                data-selected={selected || undefined}
                className="cursor-pointer"
                onClick={() => onOpen(s.id)}
                title="Open session analytics"
              >
                <td onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 cursor-pointer accent-(--accent)"
                    checked={selected}
                    disabled={selectDisabled}
                    onChange={() => onToggleSelect(s.id)}
                    aria-label={`Select session ${s.id} (${s.build_tag}) for comparison`}
                    title={selectDisabled ? `Select up to ${MAX_COMPARE} sessions` : "Select for comparison"}
                  />
                </td>
                <td>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-accenttext">#{s.id}</span>
                    <span className="font-medium">{s.build_tag}</span>
                    {isBaseline ? (
                      <span className="rounded bg-accent/15 px-1.5 py-px text-[10px] font-semibold text-accenttext">
                        BASELINE
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[11px] text-ink2">{s.suite_name}</div>
                </td>
                <td>
                  <StatusPill status={s.status} />
                </td>
                <td className="num text-right whitespace-nowrap">{formatDateTime(s.started_at)}</td>
                <td className="num text-right">{formatDuration(s.duration_seconds)}</td>
                <td className="num text-right">{formatInt(s.peak_vus)}</td>
                <td className="num text-right">{formatInt(s.total_requests)}</td>
                <td className="num text-right">{formatNum(s.throughput_rps)}</td>
                <td className="num text-right">{formatMs(s.avg_response_time_ms)}</td>
                <td className="num text-right">{formatMs(s.p90_response_time_ms)}</td>
                <td className="num text-right font-medium">{formatMs(s.p95_response_time_ms)}</td>
                <td className="num text-right">{formatMs(s.p99_response_time_ms)}</td>
                <td className={`num text-right ${errorTone(s.error_rate_pct)}`}>{formatPct(s.error_rate_pct)}</td>
                <td className="num text-right">{formatNum(mbps, 2)}</td>
                <td>
                  <span className="block max-w-72 truncate text-xs text-ink2" title={s.sla_verdict}>
                    {s.sla_verdict}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}