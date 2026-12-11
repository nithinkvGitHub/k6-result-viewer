"use client";

import type { TestRun } from "@/lib/visualizer/types";

interface VerdictBannerProps {
  run: TestRun;
}

const STATUS_STYLES = {
  passed: {
    badge: "bg-good/15 text-goodtext border-good/30",
    dot: "bg-good",
    label: "PASSED",
  },
  warning: {
    badge: "bg-warning/15 text-warningtext border-warning/30",
    dot: "bg-warning",
    label: "DEGRADED",
  },
  failed: {
    badge: "bg-critical/15 text-criticaltext border-critical/30",
    dot: "bg-critical",
    label: "FAILED",
  },
};

const INSIGHT_STYLES = {
  critical: "border-l-critical bg-critical/5",
  warning: "border-l-warning bg-warning/5",
  info: "border-l-accent bg-accent/5",
};

export function VerdictBanner({ run }: VerdictBannerProps) {
  const st = STATUS_STYLES[run.status];
  const passedThresholds = run.thresholds.filter((t) => t.passed).length;

  return (
    <div className="space-y-3">
      <div className="panel flex flex-wrap items-center justify-between gap-4 px-4 py-3">
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold ${st.badge}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
            {st.label}
          </span>
          <div>
            <h1 className="text-sm font-semibold text-ink">{run.name}</h1>
            <p className="text-xs text-ink2">
              Duration <span className="num font-mono text-ink">{(run.durationMs / 1000).toFixed(0)}s</span>
              {" · "}
              Peak <span className="num font-mono text-ink">{run.summary.peakVus} VUs</span>
              {" · "}
              Thresholds{" "}
              <span className="num font-mono text-ink">
                {passedThresholds}/{run.thresholds.length}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs text-ink2">
          <div>
            Source: <span className="font-mono text-ink">{run.sourceFormat}</span>
          </div>
          <div>
            Apdex: <span className="num font-mono font-semibold text-ink">{run.summary.apdexScore.toFixed(2)}</span>
          </div>
        </div>
      </div>

      {run.insights.length > 0 && (
        <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
          {run.insights.map((insight) => (
            <div
              key={insight.id}
              className={`rounded-md border border-hairline border-l-2 px-3 py-2.5 ${INSIGHT_STYLES[insight.severity]}`}
            >
              <div className="text-xs font-semibold text-ink">{insight.title}</div>
              <p className="mt-0.5 text-xs leading-relaxed text-ink2">{insight.detail}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
