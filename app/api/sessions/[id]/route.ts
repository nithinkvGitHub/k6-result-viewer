import { connection } from "next/server";
import { dbQueryOne } from "@/lib/db";
import type { SessionDetailResponse, TestSession } from "@/lib/types";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  await connection(); // request-bound: never prerendered or cached at build time
  try {
    const { id: idParam } = await params;
    const id = Number.parseInt(idParam, 10);
    if (Number.isNaN(id)) {
      return Response.json({ error: "id must be an integer" }, { status: 400 });
    }

    const session = await dbQueryOne<TestSession>(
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
       WHERE s.id = $1`,
      [id],
    );

    if (!session) {
      return Response.json({ error: `Session ${id} not found` }, { status: 404 });
    }
    const body: SessionDetailResponse = { session };
    return Response.json(body);
  } catch (err) {
    console.error(`GET /api/sessions/[id] failed:`, err);
    return Response.json({ error: "Failed to load session" }, { status: 500 });
  }
}