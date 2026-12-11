import Link from "next/link";
import type { SessionStatus, SlaVerdict } from "@/lib/types";

// ---------------------------------------------------------------------------
// Status pill — status colors always ship with an icon + label (never color
// alone), per the dataviz status-palette rule.
// ---------------------------------------------------------------------------

type PillTone = "good" | "warning" | "critical";

const TONE_CLASSES: Record<PillTone, string> = {
  good: "border-good/35 bg-good/10 text-goodtext",
  warning: "border-warning/40 bg-warning/12 text-warningtext",
  critical: "border-critical/35 bg-critical/10 text-criticaltext",
};

function Icon({ tone }: { tone: PillTone }) {
  const common = {
    width: 12,
    height: 12,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (tone === "good") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="m8.5 12.5 2.5 2.5 4.5-5" />
      </svg>
    );
  }
  if (tone === "warning") {
    return (
      <svg {...common}>
        <path d="M12 3.5 22 20H2L12 3.5Z" />
        <path d="M12 10v4.5" />
        <path d="M12 17.8h.01" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="9" />
      <path d="m9 9 6 6m0-6-6 6" />
    </svg>
  );
}

export function Pill({ tone, label }: { tone: PillTone; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${TONE_CLASSES[tone]}`}
    >
      <Icon tone={tone} />
      {label}
    </span>
  );
}

const STATUS_META: Record<SessionStatus, { tone: PillTone; label: string }> = {
  PASSED: { tone: "good", label: "PASSED" },
  SLA_BREACH: { tone: "warning", label: "SLA BREACH" },
  FAILED: { tone: "critical", label: "FAILED" },
};

export function StatusPill({ status }: { status: SessionStatus }) {
  const meta = STATUS_META[status] ?? { tone: "critical" as PillTone, label: status };
  return <Pill tone={meta.tone} label={meta.label} />;
}

export function VerdictPill({ verdict }: { verdict: SlaVerdict }) {
  return verdict === "PASS" ? (
    <Pill tone="good" label="PASS" />
  ) : (
    <Pill tone="critical" label="BREACH" />
  );
}

// ---------------------------------------------------------------------------
// KPI stat tile — hero figure in proportional sans figures (no tabular-nums,
// no display face), value leads.
// ---------------------------------------------------------------------------

export function KpiCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "good" | "warning" | "critical";
}) {
  const valueClass =
    tone === "good"
      ? "text-goodtext"
      : tone === "warning"
        ? "text-warningtext"
        : tone === "critical"
          ? "text-criticaltext"
          : "text-ink";
  return (
    <div className="panel px-3.5 py-3">
      <div className="text-[10.5px] font-semibold tracking-wider text-ink3 uppercase">{label}</div>
      <div className={`mt-1 text-2xl leading-tight font-semibold tracking-tight ${valueClass}`}>{value}</div>
      {sub ? <div className="mt-1 text-xs text-ink2">{sub}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Breadcrumbs
// ---------------------------------------------------------------------------

export interface Crumb {
  label: string;
  href?: string;
}

export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs text-ink2">
      {crumbs.map((crumb, i) => {
        const isLast = i === crumbs.length - 1;
        return (
          <span key={`${crumb.label}-${i}`} className="flex items-center gap-1">
            {i > 0 ? <span className="text-ink3">/</span> : null}
            {crumb.href && !isLast ? (
              <Link href={crumb.href} className="hover:text-accenttext hover:underline">
                {crumb.label}
              </Link>
            ) : (
              <span className={isLast ? "font-medium text-ink" : ""} aria-current={isLast ? "page" : undefined}>
                {crumb.label}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

export function LoadingBlock({ message = "Loading…" }: { message?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink2" role="status">
      <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
      {message}
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="panel m-4 border-critical/40 bg-critical/5 px-4 py-3 text-sm" role="alert">
      <div className="font-semibold text-criticaltext">{message}</div>
      {onRetry ? (
        <button type="button" className="btn btn-sm mt-2" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 py-16 text-center">
      <div className="text-sm font-medium text-ink">{title}</div>
      {hint ? <div className="text-xs text-ink2">{hint}</div> : null}
    </div>
  );
}