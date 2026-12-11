"use client";

import type { SessionCheck, SessionSla } from "@/lib/types";
import { formatNum, formatSigned } from "@/lib/format";
import { EmptyState, VerdictPill } from "@/components/ui";

function MarginCell({ sla }: { sla: SessionSla }) {
  const positive = sla.margin_pct >= 0;
  return (
    <span
      className={`num font-semibold ${positive ? "text-goodtext" : "text-criticaltext"}`}
      title={
        positive
          ? `${formatNum(sla.margin_pct, 1)}% headroom toward the target`
          : `${formatNum(Math.abs(sla.margin_pct), 1)}% beyond the target`
      }
    >
      {formatSigned(sla.margin_pct, 1, "%")}
    </span>
  );
}

function CheckRateCell({ check }: { check: SessionCheck }) {
  const tone =
    check.pass_rate_pct >= 99 ? "text-goodtext" : check.pass_rate_pct >= 95 ? "text-warningtext" : "text-criticaltext";
  const width = Math.max(2, Math.min(100, check.pass_rate_pct));
  const barColor =
    check.pass_rate_pct >= 99 ? "bg-good" : check.pass_rate_pct >= 95 ? "bg-warning" : "bg-critical";
  return (
    <div className="flex items-center justify-end gap-2">
      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-panel2" aria-hidden="true">
        <span className={`block h-full rounded-full ${barColor}`} style={{ width: `${width}%` }} />
      </span>
      <span className={`num w-16 text-right font-medium ${tone}`}>{formatNum(check.pass_rate_pct)}%</span>
    </div>
  );
}

/**
 * Tab 3 — SLA Thresholds & k6 Checks: configured SLA/threshold targets vs.
 * measured values with margin and PASS/BREACH badges, plus functional checks.
 */
export function SlasTab({ slas, checks }: { slas: SessionSla[]; checks: SessionCheck[] }) {
  const breachCount = slas.filter((s) => s.verdict === "BREACH").length;

  return (
    <div className="flex flex-col gap-4">
      <section className="panel overflow-x-auto">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-3 py-2">
          <h3 className="text-sm font-semibold text-ink">SLA Thresholds</h3>
          {breachCount > 0 ? (
            <span className="text-xs font-medium text-criticaltext">
              {breachCount} of {slas.length} thresholds breached
            </span>
          ) : (
            <span className="text-xs text-goodtext">All {slas.length} thresholds met</span>
          )}
        </header>
        <table className="data-grid min-w-[860px]">
          <thead>
            <tr>
              <th>Metric</th>
              <th className="text-right">Target SLA</th>
              <th className="text-right">Actual Measured</th>
              <th className="text-right" title="Positive = headroom toward target; negative = beyond target">
                Margin
              </th>
              <th className="text-right">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {slas.map((sla) => (
              <tr key={sla.id}>
                <td className="font-mono text-xs">{sla.metric}</td>
                <td className="num text-right">
                  {sla.operator} {formatNum(sla.target_value, sla.target_unit === "%" ? 2 : 0)} {sla.target_unit}
                </td>
                <td className="num text-right font-medium">
                  {formatNum(sla.actual_value, sla.target_unit === "%" ? 3 : 1)} {sla.target_unit}
                </td>
                <td className="text-right">
                  <MarginCell sla={sla} />
                </td>
                <td className="text-right">
                  <VerdictPill verdict={sla.verdict} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel overflow-x-auto">
        <header className="border-b border-hairline px-3 py-2">
          <h3 className="text-sm font-semibold text-ink">k6 Functional Checks</h3>
        </header>
        {checks.length === 0 ? (
          <EmptyState title="No checks recorded for this session" />
        ) : (
          <table className="data-grid min-w-[640px]">
            <thead>
              <tr>
                <th>Check</th>
                <th className="text-right">Pass Count</th>
                <th className="text-right">Fail Count</th>
                <th className="text-right">Pass Rate</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.id}>
                  <td className="font-mono text-xs">{check.check_name}</td>
                  <td className="num text-right">{check.pass_count.toLocaleString("en-US")}</td>
                  <td className={`num text-right ${check.fail_count > 0 ? "text-criticaltext font-medium" : ""}`}>
                    {check.fail_count.toLocaleString("en-US")}
                  </td>
                  <td className="text-right">
                    <CheckRateCell check={check} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}