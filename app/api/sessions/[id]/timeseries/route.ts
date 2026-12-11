import { connection } from "next/server";
import { dbQuery, dbQueryOne } from "@/lib/db";
import type { TestSession, TimeseriesPoint, TimeseriesResponse } from "@/lib/types";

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

    const session = await dbQueryOne<Pick<TestSession, "id">>(
      `SELECT id FROM test_sessions WHERE id = $1`,
      [id],
    );
    if (!session) {
      return Response.json({ error: `Session ${id} not found` }, { status: 404 });
    }

    const points = await dbQuery<TimeseriesPoint>(
      `SELECT elapsed_seconds, bucket_seconds, vus, http_reqs_rate, failed_rate,
              avg_rt_ms, p90_rt_ms, p95_rt_ms, p99_rt_ms,
              status_2xx, status_4xx, status_5xx, received_mbps, sent_mbps
       FROM session_timeseries
       WHERE session_id = $1
       ORDER BY elapsed_seconds`,
      [id],
    );
    const body: TimeseriesResponse = { points };
    return Response.json(body);
  } catch (err) {
    console.error("GET /api/sessions/[id]/timeseries failed:", err);
    return Response.json({ error: "Failed to load timeseries" }, { status: 500 });
  }
}