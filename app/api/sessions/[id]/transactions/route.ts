import { connection } from "next/server";
import { dbQuery, dbQueryOne } from "@/lib/db";
import type { SessionTransaction, TestSession, TransactionsResponse } from "@/lib/types";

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

    const transactions = await dbQuery<SessionTransaction>(
      `SELECT id, session_id, kind, name, method, url, pass_count, fail_count,
              min_ms, avg_ms, median_ms, p90_ms, p95_ms, p99_ms, max_ms, stddev_ms,
              error_pct, trend
       FROM session_transactions
       WHERE session_id = $1
       ORDER BY kind DESC, avg_ms DESC`,
      [id],
    );
    const body: TransactionsResponse = { transactions };
    return Response.json(body);
  } catch (err) {
    console.error("GET /api/sessions/[id]/transactions failed:", err);
    return Response.json({ error: "Failed to load transactions" }, { status: 500 });
  }
}