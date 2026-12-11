import { connection } from "next/server";
import { dbQuery } from "@/lib/db";
import type {
  CompareResponse,
  CompareSessionPayload,
  SessionTransaction,
  TestSession,
  TimeseriesPoint,
} from "@/lib/types";

const SESSION_COLUMNS = `s.id, s.suite_id, s.build_tag, s.status, s.sla_verdict, s.environment,
       s.target_host, s.script_version, s.load_generators, s.started_at,
       s.duration_seconds, s.peak_vus, s.total_requests, s.throughput_rps,
       s.avg_response_time_ms, s.p90_response_time_ms, s.p95_response_time_ms,
       s.p99_response_time_ms, s.error_rate_pct, s.received_mb, s.sent_mb,
       s.created_at, ts.name AS suite_name, ts.workspace_id, w.name AS workspace_name`;

type TimeseriesWithSession = TimeseriesPoint & { session_id: number };
type TransactionWithSession = SessionTransaction & { session_id: number };

export async function GET(request: Request): Promise<Response> {
  await connection(); // request-bound: never prerendered or cached at build time
  try {
    const url = new URL(request.url);
    const idsParam = url.searchParams.get("ids");
    const baselineParam = url.searchParams.get("baseline");

    if (!idsParam) {
      return Response.json(
        { error: "ids query parameter is required (comma-separated session ids)" },
        { status: 400 },
      );
    }
    const ids = idsParam
      .split(",")
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((v) => !Number.isNaN(v));
    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length < 2 || uniqueIds.length > 4) {
      return Response.json({ error: "Select between 2 and 4 sessions to compare" }, { status: 400 });
    }

    const baselineId = baselineParam ? Number.parseInt(baselineParam, 10) : uniqueIds[0];
    if (!uniqueIds.includes(baselineId)) {
      return Response.json({ error: "baseline must be one of the selected ids" }, { status: 400 });
    }

    const [sessions, timeseries, transactions] = await Promise.all([
      dbQuery<TestSession>(
        `SELECT ${SESSION_COLUMNS}
         FROM test_sessions s
         JOIN test_suites ts ON ts.id = s.suite_id
         JOIN workspaces w ON w.id = ts.workspace_id
         WHERE s.id = ANY($1::int[])`,
        [uniqueIds],
      ),
      dbQuery<TimeseriesWithSession>(
        `SELECT session_id, elapsed_seconds, bucket_seconds, vus, http_reqs_rate, failed_rate,
                avg_rt_ms, p90_rt_ms, p95_rt_ms, p99_rt_ms,
                status_2xx, status_4xx, status_5xx, received_mbps, sent_mbps
         FROM session_timeseries
         WHERE session_id = ANY($1::int[])
         ORDER BY session_id, elapsed_seconds`,
        [uniqueIds],
      ),
      dbQuery<TransactionWithSession>(
        `SELECT session_id, id, kind, name, method, url, pass_count, fail_count,
                min_ms, avg_ms, median_ms, p90_ms, p95_ms, p99_ms, max_ms, stddev_ms,
                error_pct, trend
         FROM session_transactions
         WHERE session_id = ANY($1::int[])
         ORDER BY session_id, kind DESC, avg_ms DESC`,
        [uniqueIds],
      ),
    ]);

    if (sessions.length !== uniqueIds.length) {
      const found = new Set(sessions.map((s) => s.id));
      const missing = uniqueIds.filter((id) => !found.has(id));
      return Response.json({ error: `Sessions not found: ${missing.join(", ")}` }, { status: 404 });
    }

    // Group child rows by session; baseline first, then the rest in selection order.
    const bySession = new Map<number, CompareSessionPayload>();
    for (const session of sessions) {
      bySession.set(session.id, { session, timeseries: [], transactions: [] });
    }
    for (const { session_id, ...point } of timeseries) {
      bySession.get(session_id)?.timeseries.push(point as TimeseriesPoint);
    }
    for (const tx of transactions) {
      bySession.get(tx.session_id)?.transactions.push(tx);
    }

    const ordered = [
      bySession.get(baselineId),
      ...uniqueIds.filter((id) => id !== baselineId).map((id) => bySession.get(id)),
    ].filter((p): p is CompareSessionPayload => p !== undefined);

    const body: CompareResponse = { baseline_id: baselineId, sessions: ordered };
    return Response.json(body);
  } catch (err) {
    console.error("GET /api/sessions/compare failed:", err);
    return Response.json({ error: "Failed to build comparison" }, { status: 500 });
  }
}