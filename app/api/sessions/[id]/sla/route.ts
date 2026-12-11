import { connection } from "next/server";
import { dbQuery, dbQueryOne } from "@/lib/db";
import type { SessionCheck, SessionSla, SlaResponse, TestSession } from "@/lib/types";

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

    const [slas, checks] = await Promise.all([
      dbQuery<SessionSla>(
        `SELECT id, session_id, metric, operator, target_value, target_unit,
                actual_value, margin_pct, verdict
         FROM session_slas
         WHERE session_id = $1
         ORDER BY id`,
        [id],
      ),
      dbQuery<SessionCheck>(
        `SELECT id, session_id, check_name, pass_count, fail_count, pass_rate_pct
         FROM session_checks
         WHERE session_id = $1
         ORDER BY id`,
        [id],
      ),
    ]);
    const body: SlaResponse = { slas, checks };
    return Response.json(body);
  } catch (err) {
    console.error("GET /api/sessions/[id]/sla failed:", err);
    return Response.json({ error: "Failed to load SLA data" }, { status: 500 });
  }
}