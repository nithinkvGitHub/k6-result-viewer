"use client";

import { Suspense, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { ComparisonReport } from "@/components/compare/ComparisonReport";
import { EmptyState, LoadingBlock } from "@/components/ui";

/** Client entry: parses ?ids=1,2,3&baseline=1 and renders the report. */
export default function ComparePage() {
  // `useSearchParams` needs a Suspense boundary for the static shell to prerender.
  return (
    <Suspense fallback={<LoadingBlock message="Loading comparison…" />}>
      <ComparePageContent />
    </Suspense>
  );
}

function ComparePageContent() {
  const searchParams = useSearchParams();
  const { ids, baselineId } = useMemo(() => {
    const parsed = (searchParams.get("ids") ?? "")
      .split(",")
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0);
    const unique = Array.from(new Set(parsed));
    const baselineParam = Number.parseInt(searchParams.get("baseline") ?? "", 10);
    const baseline = unique.includes(baselineParam) ? baselineParam : unique[0] ?? null;
    return { ids: unique, baselineId: baseline };
  }, [searchParams]);

  if (ids.length < 2) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16">
        <EmptyState
          title="Not enough sessions selected"
          hint="The regression comparison report needs 2–4 sessions. Select sessions in the explorer and click “Compare Selected”."
        />
      </div>
    );
  }
  if (ids.length > 4) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16">
        <EmptyState
          title="Too many sessions"
          hint="The comparison report supports at most 4 sessions (baseline + 3 candidates)."
        />
      </div>
    );
  }

  return <ComparisonReport ids={ids} baselineId={baselineId} />;
}