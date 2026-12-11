"use client";

import { useState } from "react";
import { GlobalBar } from "@/components/explorer/GlobalBar";
import { createDemoRun } from "@/lib/visualizer/k6Parser";
import type { TestRun } from "@/lib/visualizer/types";
import { DropzoneUploader } from "./DropzoneUploader";
import { EndpointTable } from "./EndpointTable";
import { KpiGrid } from "./KpiGrid";
import { OverviewCharts } from "./OverviewCharts";
import { ThresholdsAndChecks } from "./ThresholdsAndChecks";
import { VerdictBanner } from "./VerdictBanner";

type TabId = "overview" | "endpoints" | "checks" | "raw";

export function VisualizerWorkspace() {
  const [run, setRun] = useState<TestRun | null>(() => createDemoRun());
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [copied, setCopied] = useState(false);

  const copyPrSummary = async () => {
    if (!run) return;
    const md = [
      `### k6 Load Test Summary — ${run.name} (${run.status.toUpperCase()})`,
      `| Metric | Value |`,
      `| :--- | :--- |`,
      `| Total Requests | ${run.summary.totalRequests.toLocaleString()} (${run.summary.rps.toFixed(1)} req/s) |`,
      `| P95 / P99 Latency | ${run.summary.latency.p95.toFixed(1)}ms / ${run.summary.latency.p99.toFixed(1)}ms |`,
      `| Error Rate | ${run.summary.errorRate.toFixed(2)}% (${run.summary.failedRequests.toLocaleString()} failed) |`,
      `| Peak VUs | ${run.summary.peakVus} |`,
      `| Apdex Score | ${run.summary.apdexScore.toFixed(2)} |`,
    ].join("\n");
    await navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-plane text-ink">
      <GlobalBar
        sticky={false}
        workspaceId={null}
        suiteId={null}
        onWorkspaceChange={() => {}}
        onSuiteChange={() => {}}
      />

      {/* Sticky Sub-Header for Local Import Controls & Tabs */}
      <div className="sticky top-0 z-20 border-b border-hairline bg-panel/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2">
          <span className="text-xs font-medium text-ink2">
            Client-side k6 JSON Analyzer — parse &amp; inspect <code className="font-mono text-ink">--summary-export</code> files locally
          </span>

          <div className="flex flex-wrap items-center gap-2">
            {run && (
              <>
                <button type="button" onClick={copyPrSummary} className="btn btn-sm">
                  {copied ? "Copied PR Markdown!" : "Copy PR Summary"}
                </button>
                <button type="button" onClick={() => setRun(null)} className="btn btn-sm">
                  Upload New File
                </button>
              </>
            )}
            <DropzoneUploader onRunLoaded={(r) => { setRun(r); setActiveTab("overview"); }} compact />
          </div>
        </div>

        {/* Navigation Tabs */}
        {run && (
          <div className="mx-auto flex max-w-[1600px] items-center gap-1 border-t border-hairline px-4">
            {(
              [
                ["overview", "Overview"],
                ["endpoints", `HTTP & Endpoints (${run.endpoints.length})`],
                ["checks", `Checks & Thresholds (${run.thresholds.length})`],
                ["raw", "Raw JSON"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-current={activeTab === id ? "page" : undefined}
                onClick={() => setActiveTab(id)}
                className="tab-underline"
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <main className="mx-auto max-w-[1600px] px-4 py-5">
        {!run ? (
          <DropzoneUploader onRunLoaded={(r) => { setRun(r); setActiveTab("overview"); }} />
        ) : (
          <div className="space-y-5">
            <VerdictBanner run={run} />

            {activeTab === "overview" && (
              <div className="space-y-5">
                <KpiGrid summary={run.summary} />
                <OverviewCharts data={run.timeSeries} />
              </div>
            )}

            {activeTab === "endpoints" && <EndpointTable endpoints={run.endpoints} />}

            {activeTab === "checks" && (
              <ThresholdsAndChecks thresholds={run.thresholds} checks={run.checks} />
            )}

            {activeTab === "raw" && (
              <div className="panel p-4">
                <pre className="max-h-[70vh] overflow-auto font-mono text-xs text-ink2">
                  {JSON.stringify(run.rawJson ?? run, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
