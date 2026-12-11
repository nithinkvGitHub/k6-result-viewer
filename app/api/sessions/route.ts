import { connection } from "next/server";
import { dbQuery } from "@/lib/db";
import type { SessionStatus, SessionsResponse, TestSession } from "@/lib/types";

const VALID_STATUSES: SessionStatus[] = ["PASSED", "SLA_BREACH", "FAILED"];

export async function GET(request: Request): Promise<Response> {
  await connection(); // request-bound: never prerendered or cached at build time
  try {
    const url = new URL(request.url);
    const sp = url.searchParams;

    const suiteIdParam = sp.get("suiteId");
    const suiteId = suiteIdParam ? Number.parseInt(suiteIdParam, 10) : null;
    if (suiteIdParam !== null && Number.isNaN(suiteId)) {
      return Response.json({ error: "suiteId must be an integer" }, { status: 400 });
    }

    const from = sp.get("from"); // ISO date or datetime
    const to = sp.get("to");
    const fromTs = from ? new Date(from) : null;
    const toTs = to ? new Date(to) : null;
    if (from !== null && Number.isNaN(fromTs?.getTime())) {
      return Response.json({ error: "from must be a valid date" }, { status: 400 });
    }
    if (to !== null && Number.isNaN(toTs?.getTime())) {
      return Response.json({ error: "to must be a valid date" }, { status: 400 });
    }

    const statusParam = sp.get("status");
    const status = statusParam && VALID_STATUSES.includes(statusParam as SessionStatus) ? statusParam : null;
    if (statusParam !== null && status === null) {
      return Response.json({ error: `status must be one of ${VALID_STATUSES.join(", ")}` }, { status: 400 });
    }

    const buildTag = sp.get("buildTag"); // partial, case-insensitive match
    const limitParam = sp.get("limit");
    const limit = limitParam ? Math.min(500, Math.max(1, Number.parseInt(limitParam, 10) || 100)) : 200;

    const sessions = await dbQuery<TestSession>(
      `SELECT s.id, s.suite_id, s.build_tag, s.status, s.sla_verdict, s.environment,
              s.target_host, s.script_version, s.load_generators, s.started_at,
              s.duration_seconds, s.peak_vus, s.total_requests, s.throughput_rps,
              s.avg_response_time_ms, s.p90_response_time_ms, s.p95_response_time_ms,
              s.p99_response_time_ms, s.error_rate_pct, s.received_mb, s.sent_mb,
              s.created_at,
              ts.name AS suite_name, ts.workspace_id, w.name AS workspace_name
       FROM test_sessions s
       JOIN test_suites ts ON ts.id = s.suite_id
       JOIN workspaces w ON w.id = ts.workspace_id
       WHERE ($1::int IS NULL OR s.suite_id = $1)
         AND ($2::timestamptz IS NULL OR s.started_at >= $2)
         AND ($3::timestamptz IS NULL OR s.started_at <= $3)
         AND ($4::text IS NULL OR s.status = $4)
         AND ($5::text IS NULL OR s.build_tag ILIKE '%' || $5 || '%')
       ORDER BY s.started_at DESC
       LIMIT $6`,
      [suiteId, fromTs, toTs, status, buildTag, limit],
    );
    const body: SessionsResponse = { sessions };
    return Response.json(body);
  } catch (err) {
    console.error("GET /api/sessions failed:", err);
    return Response.json({ error: "Failed to load sessions" }, { status: 500 });
  }
}