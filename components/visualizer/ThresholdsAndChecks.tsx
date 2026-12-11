"use client";

import type { CheckGroup, ThresholdResult } from "@/lib/visualizer/types";

interface ThresholdsAndChecksProps {
  thresholds: ThresholdResult[];
  checks: CheckGroup[];
}

export function ThresholdsAndChecks({ thresholds, checks }: ThresholdsAndChecksProps) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* SLA Thresholds */}
      <div className="panel overflow-hidden">
        <div className="border-b border-hairline px-4 py-3">
          <h3 className="text-sm font-semibold text-ink">SLA Thresholds</h3>
          <p className="text-xs text-ink2">Pass/Fail gate evaluation from k6 thresholds</p>
        </div>
        {thresholds.length === 0 ? (
          <div className="p-6 text-center text-xs text-ink3">No thresholds defined in this test run.</div>
        ) : (
          <table className="data-grid">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Rule</th>
                <th className="text-right">Actual</th>
                <th className="text-right">Status</th>
              </tr>
            </thead>
            <tbody>
              {thresholds.map((t) => (
                <tr key={t.id}>
                  <td className="font-mono text-xs font-medium text-ink">{t.metric}</td>
                  <td className="font-mono text-xs text-ink2">{t.expression}</td>
                  <td className="num text-right font-mono text-xs text-ink">{t.actualValue}</td>
                  <td className="text-right">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        t.passed
                          ? "bg-good/15 text-goodtext"
                          : "bg-critical/15 text-criticaltext"
                      }`}
                    >
                      {t.passed ? "PASS" : "FAIL"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Checks Tree */}
      <div className="panel overflow-hidden">
        <div className="border-b border-hairline px-4 py-3">
          <h3 className="text-sm font-semibold text-ink">Functional Checks</h3>
          <p className="text-xs text-ink2">Assertions grouped by k6 scenario / group()</p>
        </div>
        {checks.length === 0 ? (
          <div className="p-6 text-center text-xs text-ink3">No checks recorded in this test run.</div>
        ) : (
          <div className="divide-y divide-hairline">
            {checks.map((group) => (
              <div key={group.id} className="p-4">
                <div className="mb-2.5 text-xs font-semibold tracking-wide text-ink3 uppercase">
                  {group.name}
                </div>
                <div className="space-y-3">
                  {group.checks.map((c) => (
                    <div key={c.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-ink">{c.name}</span>
                        <span className="num font-mono text-[11px] text-ink2">
                          <span className="text-goodtext">{c.passes.toLocaleString()}</span>
                          {" / "}
                          <span className={c.fails > 0 ? "text-criticaltext" : "text-ink3"}>
                            {c.fails.toLocaleString()} fail
                          </span>
                          {" · "}
                          <span className="font-semibold text-ink">{c.passRate.toFixed(2)}%</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-panel2">
                        <div
                          className={`h-full rounded-full ${
                            c.passRate >= 99
                              ? "bg-good"
                              : c.passRate >= 95
                                ? "bg-warning"
                                : "bg-critical"
                          }`}
                          style={{ width: `${Math.min(100, c.passRate)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
