"use client";

import { Suspense, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { ComparisonReportView } from "@/components/compare/ComparisonReportView";
import { EmptyState, LoadingBlock } from "@/components/ui";

export default function CompareReportPage() {
  return (
    <Suspense fallback={<LoadingBlock message="Preparing report…" />}>
      <CompareReportContent />
    </Suspense>
  );
}

function CompareReportContent() {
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

  if (ids.length < 2 || ids.length > 4) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16">
        <EmptyState
          title="Invalid report parameters"
          hint="The comparison report expects ?ids= with 2–4 session ids and an optional &baseline= id."
        />
      </div>
    );
  }

  return <ComparisonReportView ids={ids} baselineId={baselineId} />;
}