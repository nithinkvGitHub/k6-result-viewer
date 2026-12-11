"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { LiveTickPayload } from "@/app/api/live/stream/route";
import { downloadCsv, toCsv } from "@/lib/csv";
import { createDemoRun, parseK6SummaryJson } from "@/lib/visualizer/k6Parser";
import type { EndpointMetrics, TestRun } from "@/lib/visualizer/types";

type TabId = "overview" | "thresholds" | "checks" | "http" | "errors" | "logs";
type SortKey = "requests" | "rps" | "med" | "avg" | "p90" | "p95" | "p99" | "errorRate";

const GRAFANA_TOOLTIP = {
  backgroundColor: "#181B1F",
  borderColor: "#2C3235",
  borderRadius: "4px",
  fontSize: "12px",
  color: "#CCCCDC",
};

const METHOD_STYLE: Record<string, string> = {
  GET: "bg-[#3274D9]/15 text-[#6E9FFF] border-[#3274D9]/35",
  POST: "bg-[#73BF69]/15 text-[#73BF69] border-[#73BF69]/35",
  PUT: "bg-[#FF9830]/15 text-[#FF9830] border-[#FF9830]/35",
  DELETE: "bg-[#F2495C]/15 text-[#F2495C] border-[#F2495C]/35",
  ALL: "bg-[#22252B] text-[#9FA7B3] border-[#2C3235]",
};

export function GrafanaK6Viewer() {
  const [run, setRun] = useState<TestRun>(() => createDemoRun());
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [isLive, setIsLive] = useState(false);
  const [liveTicks, setLiveTicks] = useState<LiveTickPayload[]>([]);
  const [liveLogs, setLiveLogs] = useState<
    Array<{ id: string; time: string; level: "info" | "warn" | "error"; endpoint: string; message: string }>
  >([
    { id: "l1", time: "00:01", level: "info", endpoint: "k6-cloud", message: "Test run initialized in amazon:us:ashburn (250 max VUs)" },
    { id: "l2", time: "01:42", level: "warn", endpoint: "PUT /api/v2/cart/items", message: "P95 latency crossed 320ms during ramp plateau" },
    { id: "l3", time: "02:14", level: "error", endpoint: "POST /api/v2/checkout/confirm", message: "HTTP 502 Bad Gateway — upstream payment worker timeout (310 occurrences)" },
    { id: "l4", time: "02:18", level: "error", endpoint: "POST /api/v2/checkout/confirm", message: "Threshold http_req_duration p(99)<600ms breached (actual: 694ms)" },
    { id: "l5", time: "05:00", level: "info", endpoint: "k6-cloud", message: "Test run finished. Summary metrics aggregated." },
  ]);

  // Series toggles for signature Grafana Cloud k6 Overview chart
  const [showVus, setShowVus] = useState(true);
  const [showRps, setShowRps] = useState(true);
  const [showP95, setShowP95] = useState(true);
  const [showErrors, setShowErrors] = useState(true);

  // HTTP Table state
  const [httpQuery, setHttpQuery] = useState("");
  const [methodFilter, setMethodFilter] = useState("ALL");
  const [onlyFailing, setOnlyFailing] = useState(false);
  const [compactRows, setCompactRows] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>("p95");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selectedEp, setSelectedEp] = useState<EndpointMetrics | null>(null);

  // Logs filter
  const [logLevel, setLogLevel] = useState<"all" | "error" | "warn" | "info">("all");
  const [copiedPr, setCopiedPr] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const esRef = useRef<EventSource | null>(null);

  // Live SSE streaming integration
  useEffect(() => {
    if (!isLive) {
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
      return;
    }
    const es = new EventSource("/api/live/stream?profile=peak");
    esRef.current = es;
    es.onmessage = (event) => {
      try {
        const tick = JSON.parse(event.data) as LiveTickPayload;
        setLiveTicks((prev) => [...prev.slice(-59), tick]);
        if (tick.log) {
          setLiveLogs((prev) => [tick.log!, ...prev].slice(0, 60));
        }
      } catch {
        // ignore malformed frames
      }
    };
    return () => {
      es.close();
      esRef.current = null;
    };
  }, [isLive]);

  const handleFileUpload = useCallback(async (file: File) => {
    setUploadError(null);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      if (!json || typeof json !== "object" || !json.metrics) {
        throw new Error("Invalid k6 summary JSON (missing 'metrics' object).");
      }
      setIsLive(false);
      setRun(parseK6SummaryJson(json, file.name));
      setActiveTab("overview");
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to parse file.");
    }
  }, []);

  const latestLive = isLive ? liveTicks[liveTicks.length - 1] ?? null : null;

  // Unified chart data (switches seamlessly between static run and live SSE stream)
  const chartData = useMemo(() => {
    if (isLive) {
      return liveTicks.map((t) => ({
        label: t.label,
        vus: t.vus,
        rps: t.rps,
        p50: t.p50,
        p90: t.p90,
        p95: t.p95,
        p99: t.p99,
        errors: t.status4xx + t.status5xx,
        status2xx: t.status2xx,
        status4xx: t.status4xx,
        status5xx: t.status5xx,
      }));
    }
    return run.timeSeries.map((b) => ({
      label: b.label,
      vus: b.vus,
      rps: b.rps,
      p50: b.p50,
      p90: b.p90,
      p95: b.p95,
      p99: b.p99,
      errors: b.errorCount,
      status2xx: b.status2xx,
      status4xx: b.status4xx,
      status5xx: b.status5xx,
    }));
  }, [isLive, liveTicks, run.timeSeries]);

  const displaySummary = useMemo(() => {
    if (latestLive) {
      return {
        totalRequests: latestLive.totalRequests,
        rps: latestLive.rps,
        p95: latestLive.p95,
        p99: latestLive.p99,
        avg: latestLive.p50 * 1.15,
        errorRate: latestLive.errorRate,
        failedRequests: latestLive.totalErrors,
        peakVus: latestLive.vus,
        durationLabel: latestLive.label,
        thresholdsPassed: latestLive.thresholds.filter((t) => t.ok).length,
        thresholdsTotal: latestLive.thresholds.length,
      };
    }
    return {
      totalRequests: run.summary.totalRequests,
      rps: run.summary.rps,
      p95: run.summary.latency.p95,
      p99: run.summary.latency.p99,
      avg: run.summary.latency.avg,
      errorRate: run.summary.errorRate,
      failedRequests: run.summary.failedRequests,
      peakVus: run.summary.peakVus,
      durationLabel: `${Math.floor(run.durationMs / 60000)}m ${Math.round((run.durationMs % 60000) / 1000)}s`,
      thresholdsPassed: run.thresholds.filter((t) => t.passed).length,
      thresholdsTotal: run.thresholds.length,
    };
  }, [latestLive, run]);

  // Filtered HTTP endpoints
  const maxP99 = useMemo(
    () => Math.max(1, ...run.endpoints.map((e) => e.latency.p99)),
    [run.endpoints],
  );

  const filteredEndpoints = useMemo(() => {
    const q = httpQuery.trim().toLowerCase();
    return [...run.endpoints]
      .filter((e) => {
        if (methodFilter !== "ALL" && e.method !== methodFilter) return false;
        if (onlyFailing && e.errorRate <= 0) return false;
        if (q && !e.name.toLowerCase().includes(q) && !e.url.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const val = (e: EndpointMetrics) =>
          sortBy === "requests" || sortBy === "rps" || sortBy === "errorRate"
            ? e[sortBy]
            : e.latency[sortBy];
        return sortDir === "desc" ? val(b) - val(a) : val(a) - val(b);
      });
  }, [run.endpoints, httpQuery, methodFilter, onlyFailing, sortBy, sortDir]);

  const toggleSort = (k: SortKey) => {
    if (sortBy === k) setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    else {
      setSortBy(k);
      setSortDir("desc");
    }
  };

  const copyPrMarkdown = async () => {
    const md = [
      `### k6 Cloud Test Run: ${run.name}`,
      `- **Status:** ${isLive ? "RUNNING (LIVE)" : run.status.toUpperCase()}`,
      `- **Requests:** ${displaySummary.totalRequests.toLocaleString()} (${displaySummary.rps.toFixed(1)} req/s)`,
      `- **P95 / P99 Latency:** ${displaySummary.p95.toFixed(1)}ms / ${displaySummary.p99.toFixed(1)}ms`,
      `- **Error Rate:** ${displaySummary.errorRate.toFixed(2)}%`,
    ].join("\n");
    await navigator.clipboard.writeText(md);
    setCopiedPr(true);
    setTimeout(() => setCopiedPr(false), 1800);
  };

  const totalChecksPass = run.checks.reduce(
    (acc, g) => acc + g.checks.reduce((s, c) => s + c.passes, 0),
    0,
  );
  const totalChecksAll = run.checks.reduce(
    (acc, g) => acc + g.checks.reduce((s, c) => s + c.passes + c.fails, 0),
    0,
  );
  const checkPassPct = totalChecksAll > 0 ? (totalChecksPass / totalChecksAll) * 100 : 100;

  return (
    <div className="min-h-screen bg-[#111217] text-[#CCCCDC] antialiased">
      {/* Top Grafana Cloud k6 Header */}
      <header className="sticky top-0 z-30 border-b border-[#2C3235] bg-[#181B1F]">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-5 py-2.5">
          {/* Left: k6 Logo + Breadcrumbs */}
          <div className="flex items-center gap-2.5 text-xs">
            <Link
              href="/"
              className="flex items-center gap-2 rounded px-1.5 py-1 text-[#CCCCDC] hover:bg-[#22252B]"
              title="Back to Portal"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded bg-[#7D64FF] font-mono text-[11px] font-bold text-white">
                k6
              </span>
              <span className="font-semibold text-white">Grafana Cloud k6</span>
            </Link>
            <span className="text-[#52545C]">/</span>
            <Link href="/" className="text-[#8E9299] hover:text-white">
              Sessions
            </Link>
            <span className="text-[#52545C]">/</span>
            <span className="font-medium text-white">
              {isLive ? "Live Stream — Checkout API" : run.name}
            </span>

            {/* Run Status Pill */}
            {isLive ? (
              <span className="ml-1 inline-flex items-center gap-1.5 rounded border border-[#73BF69]/40 bg-[#73BF69]/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#73BF69]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#73BF69]" />
                RUNNING · LIVE
              </span>
            ) : run.status === "passed" ? (
              <span className="ml-1 inline-flex items-center gap-1.5 rounded border border-[#73BF69]/40 bg-[#73BF69]/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#73BF69]">
                ✓ PASSED
              </span>
            ) : (
              <span className="ml-1 inline-flex items-center gap-1.5 rounded border border-[#F2495C]/40 bg-[#F2495C]/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#F2495C]">
                ✕ FAILED
              </span>
            )}
          </div>

          {/* Right: Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileUpload(f);
                e.target.value = "";
              }}
            />

            <button
              type="button"
              onClick={() => {
                if (!isLive) setLiveTicks([]);
                setIsLive((v) => !v);
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
                isLive
                  ? "border-[#F2495C]/50 bg-[#F2495C]/15 text-[#F2495C] hover:bg-[#F2495C]/25"
                  : "border-[#7D64FF] bg-[#7D64FF] text-white hover:bg-[#6B50F5]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isLive ? "bg-[#F2495C]" : "animate-pulse bg-white"
                }`}
              />
              {isLive ? "Stop Live Stream" : "Start Live Run"}
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="cursor-pointer rounded border border-[#2C3235] bg-[#22252B] px-3 py-1.5 text-xs font-medium text-[#CCCCDC] hover:border-[#464C54] hover:text-white"
            >
              Import k6 JSON
            </button>

            <button
              type="button"
              onClick={copyPrMarkdown}
              className="cursor-pointer rounded border border-[#2C3235] bg-[#22252B] px-3 py-1.5 text-xs font-medium text-[#CCCCDC] hover:border-[#464C54] hover:text-white"
            >
              {copiedPr ? "Copied!" : "Share / PR Summary"}
            </button>
          </div>
        </div>

        {/* Metadata Strip (Signature Grafana Cloud k6 sub-bar) */}
        <div className="border-t border-[#2C3235] bg-[#14161B]">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-6 gap-y-1.5 px-5 py-2 text-[11px] text-[#8E9299]">
            <div>
              Duration: <span className="num font-mono text-[#CCCCDC]">{displaySummary.durationLabel}</span>
            </div>
            <div>
              Max VUs: <span className="num font-mono text-[#CCCCDC]">{displaySummary.peakVus}</span>
            </div>
            <div>
              Load Zone: <span className="font-mono text-[#CCCCDC]">amazon:us:ashburn</span>
            </div>
            <div>
              Thresholds:{" "}
              <span
                className={`num font-mono font-semibold ${
                  displaySummary.thresholdsPassed === displaySummary.thresholdsTotal
                    ? "text-[#73BF69]"
                    : "text-[#F2495C]"
                }`}
              >
                {displaySummary.thresholdsPassed}/{displaySummary.thresholdsTotal} passed
              </span>
            </div>
            <div>
              Checks:{" "}
              <span className="num font-mono font-semibold text-[#73BF69]">
                {checkPassPct.toFixed(1)}%
              </span>
            </div>
            {uploadError && (
              <div className="ml-auto font-medium text-[#F2495C]">{uploadError}</div>
            )}
          </div>
        </div>

        {/* Grafana Cloud k6 Navigation Tabs */}
        <div className="border-t border-[#2C3235] bg-[#181B1F]">
          <div className="mx-auto flex max-w-[1600px] items-center gap-1 overflow-x-auto px-5">
            {(
              [
                ["overview", "Overview"],
                ["thresholds", `Thresholds (${displaySummary.thresholdsTotal})`],
                ["checks", `Checks (${run.checks.reduce((s, g) => s + g.checks.length, 0)})`],
                ["http", `HTTP (${run.endpoints.length})`],
                ["errors", `Errors (${displaySummary.failedRequests.toLocaleString()})`],
                ["logs", `Logs (${liveLogs.length})`],
              ] as const
            ).map(([id, label]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`-mb-px cursor-pointer border-b-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? "border-[#7D64FF] text-white"
                      : "border-transparent text-[#8E9299] hover:text-[#CCCCDC]"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content Canvas */}
      <main className="w-full space-y-4 px-5 py-5">
        {/* TAB 1: OVERVIEW */}
        {activeTab === "overview" && (
          <>
            {/* 4 Hero Summary Tiles */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                {
                  label: "Total Requests",
                  value: displaySummary.totalRequests.toLocaleString(),
                  sub: `${displaySummary.peakVus} peak VUs`,
                  accent: "#7D64FF",
                },
                {
                  label: "Request Rate",
                  value: `${displaySummary.rps.toFixed(1)} req/s`,
                  sub: "Avg throughput",
                  accent: "#73BF69",
                },
                {
                  label: "P95 Response Time",
                  value: `${displaySummary.p95.toFixed(1)} ms`,
                  sub: `P99 ${displaySummary.p99.toFixed(1)}ms · Avg ${displaySummary.avg.toFixed(1)}ms`,
                  accent: "#FF9830",
                },
                {
                  label: "HTTP Failures",
                  value: `${displaySummary.errorRate.toFixed(2)}%`,
                  sub: `${displaySummary.failedRequests.toLocaleString()} failed requests`,
                  accent: displaySummary.errorRate > 1 ? "#F2495C" : "#73BF69",
                },
              ].map((tile) => (
                <div
                  key={tile.label}
                  className="rounded border border-[#2C3235] bg-[#181B1F] p-4"
                  style={{ borderTopWidth: "2px", borderTopColor: tile.accent }}
                >
                  <div className="text-[11px] font-medium tracking-wide text-[#8E9299] uppercase">
                    {tile.label}
                  </div>
                  <div className="num mt-1.5 font-mono text-2xl font-semibold text-white">
                    {tile.value}
                  </div>
                  <div className="num mt-1 font-mono text-[11px] text-[#8E9299]">{tile.sub}</div>
                </div>
              ))}
            </div>

            {/* Signature Grafana Cloud k6 Combined Performance Overview Chart */}
            <div className="rounded border border-[#2C3235] bg-[#181B1F] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-white">Performance Overview</h2>
                  <p className="text-xs text-[#8E9299]">
                    Click legend pills to toggle Virtual Users, Request Rate, P95 Response Time, and Failures
                  </p>
                </div>

                {/* Interactive Grafana Legend Toggles */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {[
                    { label: "Virtual Users", color: "#B877D9", active: showVus, toggle: () => setShowVus((v) => !v) },
                    { label: "Request Rate (req/s)", color: "#73BF69", active: showRps, toggle: () => setShowRps((v) => !v) },
                    { label: "P95 Latency (ms)", color: "#FF9830", active: showP95, toggle: () => setShowP95((v) => !v) },
                    { label: "Errors", color: "#F2495C", active: showErrors, toggle: () => setShowErrors((v) => !v) },
                  ].map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={s.toggle}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 font-mono transition-opacity ${
                        s.active
                          ? "border-[#2C3235] bg-[#22252B] text-white"
                          : "border-transparent bg-transparent text-[#52545C] opacity-60"
                      }`}
                    >
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} syncId="grafana-k6" margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#2C3235" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: "#8E9299", fontSize: 11 }} stroke="#2C3235" />
                    <YAxis yAxisId="left" tick={{ fill: "#8E9299", fontSize: 11 }} stroke="#2C3235" width={48} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fill: "#8E9299", fontSize: 11 }} stroke="#2C3235" unit="ms" width={54} />
                    <Tooltip contentStyle={GRAFANA_TOOLTIP} />
                    {showVus && (
                      <Area yAxisId="left" isAnimationActive={!isLive} type="monotone" dataKey="vus" name="VUs" fill="#B877D9" fillOpacity={0.14} stroke="#B877D9" strokeWidth={1.5} />
                    )}
                    {showRps && (
                      <Line yAxisId="left" isAnimationActive={!isLive} type="monotone" dataKey="rps" name="Req/s" stroke="#73BF69" dot={false} strokeWidth={2} />
                    )}
                    {showP95 && (
                      <Line yAxisId="right" isAnimationActive={!isLive} type="monotone" dataKey="p95" name="P95 (ms)" stroke="#FF9830" dot={false} strokeWidth={2} />
                    )}
                    {showErrors && (
                      <Bar yAxisId="left" isAnimationActive={!isLive} dataKey="errors" name="Errors" fill="#F2495C" fillOpacity={0.75} barSize={8} />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Secondary Synchronized Charts */}
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded border border-[#2C3235] bg-[#181B1F] p-4">
                <h3 className="mb-3 text-xs font-semibold tracking-wide text-white uppercase">
                  Response Time Percentiles (ms)
                </h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={chartData} syncId="grafana-k6" margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="#2C3235" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: "#8E9299", fontSize: 11 }} stroke="#2C3235" />
                      <YAxis tick={{ fill: "#8E9299", fontSize: 11 }} stroke="#2C3235" unit="ms" width={52} />
                      <Tooltip contentStyle={GRAFANA_TOOLTIP} />
                      <Line isAnimationActive={!isLive} type="monotone" dataKey="p50" name="P50" stroke="#5794F2" dot={false} strokeWidth={1.5} />
                      <Line isAnimationActive={!isLive} type="monotone" dataKey="p90" name="P90" stroke="#7D64FF" dot={false} strokeWidth={1.5} />
                      <Line isAnimationActive={!isLive} type="monotone" dataKey="p95" name="P95" stroke="#FF9830" dot={false} strokeWidth={2} />
                      <Line isAnimationActive={!isLive} type="monotone" dataKey="p99" name="P99" stroke="#F2495C" dot={false} strokeWidth={2} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded border border-[#2C3235] bg-[#181B1F] p-4">
                <h3 className="mb-3 text-xs font-semibold tracking-wide text-white uppercase">
                  HTTP Status Codes Over Time
                </h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={chartData} syncId="grafana-k6" margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="#2C3235" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: "#8E9299", fontSize: 11 }} stroke="#2C3235" />
                      <YAxis tick={{ fill: "#8E9299", fontSize: 11 }} stroke="#2C3235" width={48} />
                      <Tooltip contentStyle={GRAFANA_TOOLTIP} />
                      <Area isAnimationActive={!isLive} type="monotone" stackId="s" dataKey="status2xx" name="2xx" fill="#73BF69" fillOpacity={0.35} stroke="#73BF69" />
                      <Area isAnimationActive={!isLive} type="monotone" stackId="s" dataKey="status4xx" name="4xx" fill="#FF9830" fillOpacity={0.5} stroke="#FF9830" />
                      <Area isAnimationActive={!isLive} type="monotone" stackId="s" dataKey="status5xx" name="5xx" fill="#F2495C" fillOpacity={0.65} stroke="#F2495C" />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </>
        )}

        {/* TAB 2: THRESHOLDS */}
        {activeTab === "thresholds" && (
          <div className="rounded border border-[#2C3235] bg-[#181B1F]">
            <div className="border-b border-[#2C3235] px-4 py-3">
              <h2 className="text-sm font-semibold text-white">Thresholds</h2>
              <p className="text-xs text-[#8E9299]">Pass/Fail SLA criteria evaluated on this test run</p>
            </div>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#2C3235] bg-[#22252B] text-[11px] text-[#8E9299] uppercase">
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Metric</th>
                  <th className="px-4 py-2.5">Threshold Expression</th>
                  <th className="px-4 py-2.5 text-right">Actual Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2C3235]">
                {run.thresholds.map((t) => (
                  <tr key={t.id} className="hover:bg-[#22252B]/60">
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          t.passed
                            ? "bg-[#73BF69]/15 text-[#73BF69]"
                            : "bg-[#F2495C]/15 text-[#F2495C]"
                        }`}
                      >
                        {t.passed ? "✓ PASSED" : "✕ FAILED"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono font-medium text-white">{t.metric}</td>
                    <td className="px-4 py-2.5 font-mono text-[#CCCCDC]">{t.expression}</td>
                    <td className="num px-4 py-2.5 text-right font-mono text-white">{t.actualValue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 3: CHECKS */}
        {activeTab === "checks" && (
          <div className="space-y-3">
            {run.checks.map((group) => (
              <div key={group.id} className="rounded border border-[#2C3235] bg-[#181B1F]">
                <div className="border-b border-[#2C3235] bg-[#22252B] px-4 py-2.5 text-xs font-semibold text-white">
                  {group.name}
                </div>
                <div className="divide-y divide-[#2C3235]">
                  {group.checks.map((c) => (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 text-xs">
                      <div className="min-w-48 font-medium text-white">{c.name}</div>
                      <div className="flex flex-1 items-center gap-3">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#22252B]">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, c.passRate)}%`,
                              backgroundColor: c.passRate >= 99 ? "#73BF69" : c.passRate >= 95 ? "#FF9830" : "#F2495C",
                            }}
                          />
                        </div>
                        <span className="num w-14 text-right font-mono font-semibold text-white">
                          {c.passRate.toFixed(1)}%
                        </span>
                        <span className="num w-36 text-right font-mono text-[11px] text-[#8E9299]">
                          <span className="text-[#73BF69]">{c.passes.toLocaleString()}</span> /{" "}
                          <span className={c.fails > 0 ? "text-[#F2495C]" : "text-[#8E9299]"}>
                            {c.fails.toLocaleString()}
                          </span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB 4: HTTP REQUESTS TABLE */}
        {activeTab === "http" && (
          <div className="space-y-3">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#2C3235] bg-[#181B1F] px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  value={httpQuery}
                  onChange={(e) => setHttpQuery(e.target.value)}
                  placeholder="Filter HTTP URLs or names…"
                  className="w-60 rounded border border-[#2C3235] bg-[#111217] px-2.5 py-1.5 text-xs text-white placeholder:text-[#6E737D] focus:border-[#7D64FF] focus:outline-none"
                />
                <div className="flex overflow-hidden rounded border border-[#2C3235] bg-[#111217] p-0.5 text-[11px]">
                  {["ALL", "GET", "POST", "PUT"].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMethodFilter(m)}
                      className={`cursor-pointer rounded px-2 py-1 font-mono ${
                        methodFilter === m ? "bg-[#22252B] text-white" : "text-[#8E9299] hover:text-white"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#8E9299]">
                  <input
                    type="checkbox"
                    checked={onlyFailing}
                    onChange={(e) => setOnlyFailing(e.target.checked)}
                    className="accent-[#7D64FF]"
                  />
                  Failing only
                </label>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCompactRows((c) => !c)}
                  className="cursor-pointer rounded border border-[#2C3235] bg-[#22252B] px-2.5 py-1 text-xs text-[#CCCCDC] hover:text-white"
                >
                  {compactRows ? "Density: Compact" : "Density: Default"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      "k6-http-requests.csv",
                      toCsv(
                        filteredEndpoints.map((e) => ({
                          method: e.method,
                          name: e.name,
                          requests: e.requests,
                          rps: e.rps,
                          avg_ms: e.latency.avg,
                          p95_ms: e.latency.p95,
                          p99_ms: e.latency.p99,
                          error_pct: e.errorRate,
                        })),
                      ),
                    )
                  }
                  className="cursor-pointer rounded border border-[#2C3235] bg-[#22252B] px-2.5 py-1 text-xs text-[#CCCCDC] hover:text-white"
                >
                  Export CSV
                </button>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto rounded border border-[#2C3235] bg-[#181B1F]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#2C3235] bg-[#22252B] text-[11px] text-[#8E9299] uppercase">
                    <th className="px-3.5 py-2.5">URL / Name</th>
                    {(
                      [
                        ["requests", "Reqs"],
                        ["rps", "Req/s"],
                        ["med", "Med"],
                        ["avg", "Avg"],
                        ["p90", "P90"],
                        ["p95", "P95"],
                        ["p99", "P99"],
                      ] as const
                    ).map(([k, label]) => (
                      <th
                        key={k}
                        onClick={() => toggleSort(k)}
                        className="cursor-pointer px-3 py-2.5 text-right hover:text-white"
                      >
                        {label} {sortBy === k ? (sortDir === "desc" ? "↓" : "↑") : ""}
                      </th>
                    ))}
                    <th className="w-32 px-3 py-2.5">Spread</th>
                    <th
                      onClick={() => toggleSort("errorRate")}
                      className="cursor-pointer px-3 py-2.5 text-right hover:text-white"
                    >
                      Err % {sortBy === "errorRate" ? (sortDir === "desc" ? "↓" : "↑") : ""}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2C3235]">
                  {filteredEndpoints.map((ep) => {
                    const py = compactRows ? "py-1.5" : "py-2.5";
                    const medPct = (ep.latency.med / maxP99) * 100;
                    const p95Pct = (ep.latency.p95 / maxP99) * 100;
                    const p99Pct = (ep.latency.p99 / maxP99) * 100;
                    return (
                      <tr
                        key={ep.id}
                        onClick={() => setSelectedEp(ep)}
                        className="cursor-pointer hover:bg-[#22252B]/70"
                      >
                        <td className={`px-3.5 ${py}`}>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                METHOD_STYLE[ep.method] ?? METHOD_STYLE.ALL
                              }`}
                            >
                              {ep.method}
                            </span>
                            <span className="font-mono text-white">{ep.name}</span>
                          </div>
                        </td>
                        <td className={`num px-3 text-right font-mono ${py}`}>{ep.requests.toLocaleString()}</td>
                        <td className={`num px-3 text-right font-mono ${py}`}>{ep.rps.toFixed(1)}</td>
                        <td className={`num px-3 text-right font-mono text-[#8E9299] ${py}`}>{ep.latency.med.toFixed(1)}ms</td>
                        <td className={`num px-3 text-right font-mono ${py}`}>{ep.latency.avg.toFixed(1)}ms</td>
                        <td className={`num px-3 text-right font-mono text-[#8E9299] ${py}`}>{ep.latency.p90.toFixed(1)}ms</td>
                        <td className={`num px-3 text-right font-mono font-semibold text-[#FF9830] ${py}`}>{ep.latency.p95.toFixed(1)}ms</td>
                        <td className={`num px-3 text-right font-mono text-[#F2495C] ${py}`}>{ep.latency.p99.toFixed(1)}ms</td>
                        <td className={`px-3 ${py}`}>
                          <div className="relative h-1.5 w-full rounded-full bg-[#22252B]">
                            <div
                              className="absolute top-0 bottom-0 rounded-full bg-[#F2495C]/45"
                              style={{ left: `${medPct}%`, width: `${Math.max(2, p99Pct - medPct)}%` }}
                            />
                            <div
                              className="absolute top-0 bottom-0 rounded-full bg-[#FF9830]"
                              style={{ left: `${medPct}%`, width: `${Math.max(2, p95Pct - medPct)}%` }}
                            />
                          </div>
                        </td>
                        <td className={`num px-3 text-right font-mono ${py}`}>
                          <span
                            className={
                              ep.errorRate >= 2
                                ? "font-semibold text-[#F2495C]"
                                : ep.errorRate > 0
                                  ? "text-[#FF9830]"
                                  : "text-[#73BF69]"
                            }
                          >
                            {ep.errorRate.toFixed(2)}%
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: ERRORS */}
        {activeTab === "errors" && (
          <div className="space-y-4">
            <div className="rounded border border-[#2C3235] bg-[#181B1F] p-4">
              <h2 className="mb-2 text-sm font-semibold text-white">HTTP Error Timeline</h2>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="#2C3235" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: "#8E9299", fontSize: 11 }} stroke="#2C3235" />
                    <YAxis tick={{ fill: "#8E9299", fontSize: 11 }} stroke="#2C3235" width={42} />
                    <Tooltip contentStyle={GRAFANA_TOOLTIP} />
                    <Bar isAnimationActive={!isLive} dataKey="status4xx" stackId="e" name="4xx" fill="#FF9830" />
                    <Bar isAnimationActive={!isLive} dataKey="status5xx" stackId="e" name="5xx" fill="#F2495C" />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded border border-[#2C3235] bg-[#181B1F]">
              <div className="border-b border-[#2C3235] px-4 py-3 text-sm font-semibold text-white">
                Failing Endpoints
              </div>
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#2C3235] bg-[#22252B] text-[11px] text-[#8E9299] uppercase">
                    <th className="px-4 py-2.5">Endpoint</th>
                    <th className="px-4 py-2.5">Status Codes</th>
                    <th className="px-4 py-2.5 text-right">Error Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2C3235]">
                  {run.endpoints
                    .filter((e) => e.errorRate > 0)
                    .map((ep) => (
                      <tr key={ep.id} className="hover:bg-[#22252B]/60">
                        <td className="px-4 py-2.5 font-mono text-white">
                          {ep.method} {ep.name}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[#8E9299]">
                          {Object.entries(ep.statusCounts)
                            .filter(([code]) => !code.startsWith("2"))
                            .map(([code, cnt]) => `${code} (${cnt})`)
                            .join(" · ")}
                        </td>
                        <td className="num px-4 py-2.5 text-right font-mono font-semibold text-[#F2495C]">
                          {ep.errorRate.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 6: LOGS */}
        {activeTab === "logs" && (
          <div className="rounded border border-[#2C3235] bg-[#181B1F]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2C3235] px-4 py-2.5">
              <span className="text-sm font-semibold text-white">Test Run Logs</span>
              <div className="flex overflow-hidden rounded border border-[#2C3235] bg-[#111217] p-0.5 text-[11px]">
                {(["all", "error", "warn", "info"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLogLevel(lvl)}
                    className={`cursor-pointer rounded px-2.5 py-1 font-mono uppercase ${
                      logLevel === lvl ? "bg-[#22252B] text-white" : "text-[#8E9299] hover:text-white"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
            <div className="max-h-[60vh] divide-y divide-[#2C3235] overflow-y-auto font-mono text-xs">
              {liveLogs
                .filter((l) => logLevel === "all" || l.level === logLevel)
                .map((entry) => (
                  <div key={entry.id} className="flex items-start gap-3 px-4 py-2 hover:bg-[#22252B]/50">
                    <span className="num shrink-0 text-[#6E737D]">{entry.time}</span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        entry.level === "error"
                          ? "bg-[#F2495C]/15 text-[#F2495C]"
                          : entry.level === "warn"
                            ? "bg-[#FF9830]/15 text-[#FF9830]"
                            : "bg-[#3274D9]/15 text-[#6E9FFF]"
                      }`}
                    >
                      {entry.level}
                    </span>
                    <span className="shrink-0 text-[#B877D9]">{entry.endpoint}</span>
                    <span className="text-[#CCCCDC]">{entry.message}</span>
                  </div>
                ))}
            </div>
          </div>
        )}
      </main>

      {/* Slide-Over HTTP Timing Waterfall Drawer */}
      {selectedEp && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60"
          onClick={() => setSelectedEp(null)}
        >
          <div
            className="h-full w-full max-w-lg overflow-y-auto border-l border-[#2C3235] bg-[#181B1F] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#2C3235] pb-3">
              <div>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    METHOD_STYLE[selectedEp.method] ?? METHOD_STYLE.ALL
                  }`}
                >
                  {selectedEp.method}
                </span>
                <h3 className="mt-1.5 font-mono text-sm font-semibold text-white">{selectedEp.name}</h3>
                <p className="mt-0.5 break-all font-mono text-[11px] text-[#8E9299]">{selectedEp.url}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEp(null)}
                className="cursor-pointer rounded border border-[#2C3235] bg-[#22252B] px-2.5 py-1 text-xs text-white"
              >
                Close
              </button>
            </div>

            <div className="mt-4 grid grid-cols-4 gap-2">
              {(
                [
                  ["Min", selectedEp.latency.min],
                  ["Med", selectedEp.latency.med],
                  ["Avg", selectedEp.latency.avg],
                  ["P90", selectedEp.latency.p90],
                  ["P95", selectedEp.latency.p95],
                  ["P99", selectedEp.latency.p99],
                  ["Max", selectedEp.latency.max],
                ] as const
              ).map(([label, v]) => (
                <div key={label} className="rounded border border-[#2C3235] bg-[#111217] p-2">
                  <div className="text-[10px] text-[#8E9299] uppercase">{label}</div>
                  <div className="num font-mono text-xs font-semibold text-white">{v.toFixed(1)}ms</div>
                </div>
              ))}
            </div>

            <div className="mt-5">
              <h4 className="mb-2 text-xs font-semibold tracking-wide text-[#8E9299] uppercase">
                HTTP Request Timing Breakdown
              </h4>
              {(() => {
                const phases = [
                  { label: "Blocked / DNS", val: selectedEp.timings.blocked, color: "#6E737D" },
                  { label: "Connecting", val: selectedEp.timings.connecting, color: "#5794F2" },
                  { label: "TLS Handshake", val: selectedEp.timings.tls, color: "#7D64FF" },
                  { label: "Waiting (TTFB)", val: selectedEp.timings.waiting, color: "#FF9830" },
                  { label: "Receiving", val: selectedEp.timings.receiving, color: "#73BF69" },
                ];
                const total = Math.max(0.01, phases.reduce((s, p) => s + p.val, 0));
                return (
                  <div className="space-y-2.5">
                    <div className="flex h-3 w-full overflow-hidden rounded bg-[#111217]">
                      {phases.map((p) => (
                        <div
                          key={p.label}
                          style={{ width: `${(p.val / total) * 100}%`, backgroundColor: p.color }}
                        />
                      ))}
                    </div>
                    {phases.map((p) => (
                      <div key={p.label} className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 text-[#CCCCDC]">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
                          {p.label}
                        </span>
                        <span className="num font-mono text-white">
                          {p.val.toFixed(1)}ms ({((p.val / total) * 100).toFixed(0)}%)
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
