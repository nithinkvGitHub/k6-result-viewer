"use client";

import type { TestSession } from "@/lib/types";
import { formatDateTime, formatDuration, formatInt } from "@/lib/format";
import { StatusPill } from "@/components/ui";

function MetaItem({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold tracking-wider text-ink2 uppercase">{label}</dt>
      <dd className={`truncate text-xs font-medium text-ink ${mono ? "font-mono" : ""}`} title={value}>
        {value}
      </dd>
    </div>
  );
}

/**
 * Pinned Session Metadata Header — stays visible above the analytical tabs
 * while scrolling the session dashboard.
 */
export function MetadataHeader({ session }: { session: TestSession }) {
  return (
    <div className="border-b border-hairline bg-panel px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-bold text-accenttext">#{session.id}</span>
          <span className="font-mono text-base font-semibold text-ink">{session.build_tag}</span>
          <StatusPill status={session.status} />
        </div>
        <span className="hidden h-5 w-px bg-hairline sm:block" aria-hidden="true" />
        <span className="text-xs text-ink2">{session.suite_name}</span>
        <span
          className="ml-auto max-w-full truncate rounded border border-hairline bg-panel2 px-2 py-0.5 text-[11px] text-ink2"
          title={session.sla_verdict}
        >
          {session.sla_verdict}
        </span>
      </div>

      <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4 lg:grid-cols-8">
        <MetaItem label="Environment" value={session.environment} />
        <MetaItem label="Target Host" value={session.target_host} mono />
        <MetaItem label="Script Version" value={session.script_version} mono />
        <MetaItem label="Load Generators" value={formatInt(session.load_generators)} />
        <MetaItem label="Started" value={formatDateTime(session.started_at)} />
        <MetaItem label="Duration" value={formatDuration(session.duration_seconds)} />
        <MetaItem label="Peak VUs" value={formatInt(session.peak_vus)} />
        <MetaItem label="Total Requests" value={formatInt(session.total_requests)} />
      </dl>
    </div>
  );
}