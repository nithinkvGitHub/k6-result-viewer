"use client";

import { useMemo } from "react";
import type { SessionError } from "@/lib/types";
import { formatDateTime, formatInt } from "@/lib/format";
import { EmptyState } from "@/components/ui";

function statusTone(status: number | null): string {
  if (status === null) return "bg-panel2 text-ink2";
  if (status >= 500) return "bg-critical/12 text-criticaltext";
  if (status >= 400) return "bg-warning/15 text-warningtext";
  return "bg-panel2 text-ink2";
}

/**
 * Tab 4 — Error Log & Diagnostics: aggregated errors grouped by HTTP status
 * code, endpoint and message, with first/last occurrence and frequency.
 */
export function ErrorsTab({ errors }: { errors: SessionError[] }) {
  const byStatus = useMemo(() => {
    const map = new Map<string, { count: number; frequency: number }>();
    for (const err of errors) {
      const key = err.http_status === null ? "NET" : String(err.http_status);
      const entry = map.get(key) ?? { count: 0, frequency: 0 };
      entry.count += 1;
      entry.frequency += err.frequency;
      map.set(key, entry);
    }
    return [...map.entries()].sort((a, b) => b[1].frequency - a[1].frequency);
  }, [errors]);

  const totalFrequency = errors.reduce((sum, e) => sum + e.frequency, 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-ink2">
          {errors.length} error group{errors.length === 1 ? "" : "s"} · {formatInt(totalFrequency)} total occurrences
        </span>
        <span className="h-4 w-px bg-hairline" aria-hidden="true" />
        {byStatus.map(([status, agg]) => (
          <span
            key={status}
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${statusTone(
              status === "NET" ? null : Number(status),
            )}`}
            title={`${agg.count} endpoint group(s), ${formatInt(agg.frequency)} occurrences`}
          >
            {status} × {formatInt(agg.frequency)}
          </span>
        ))}
      </div>

      {errors.length === 0 ? (
        <div className="panel">
          <EmptyState title="No errors recorded" hint="This session completed without HTTP or network errors." />
        </div>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="data-grid min-w-[980px]">
            <thead>
              <tr>
                <th className="w-16">Status</th>
                <th>Endpoint</th>
                <th>Error Message</th>
                <th className="text-right">First Occurrence</th>
                <th className="text-right">Last Occurrence</th>
                <th className="text-right">Frequency</th>
              </tr>
            </thead>
            <tbody>
              {errors.map((err) => (
                <tr key={err.id}>
                  <td>
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${statusTone(err.http_status)}`}
                    >
                      {err.http_status ?? "NET"}
                    </span>
                  </td>
                  <td className="font-mono text-xs whitespace-nowrap">{err.endpoint}</td>
                  <td className="text-xs">
                    <span className="block max-w-md truncate" title={err.error_message}>
                      {err.error_message}
                    </span>
                  </td>
                  <td className="num text-right text-xs whitespace-nowrap">{formatDateTime(err.first_occurrence)}</td>
                  <td className="num text-right text-xs whitespace-nowrap">{formatDateTime(err.last_occurrence)}</td>
                  <td className="num text-right font-medium">{formatInt(err.frequency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}