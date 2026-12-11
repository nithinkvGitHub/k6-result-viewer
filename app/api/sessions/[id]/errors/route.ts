import { connection } from "next/server";
import { dbQuery, dbQueryOne } from "@/lib/db";
import type { ErrorsResponse, SessionError, TestSession } from "@/lib/types";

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

    const errors = await dbQuery<SessionError>(
      `SELECT id, session_id, http_status, endpoint, error_message,
              first_occurrence, last_occurrence, frequency
       FROM session_errors
       WHERE session_id = $1
       ORDER BY frequency DESC`,
      [id],
    );
    const body: ErrorsResponse = { errors };
    return Response.json(body);
  } catch (err) {
    console.error("GET /api/sessions/[id]/errors failed:", err);
    return Response.json({ error: "Failed to load error log" }, { status: 500 });
  }
}