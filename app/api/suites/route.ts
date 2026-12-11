import { connection } from "next/server";
import { dbQuery } from "@/lib/db";
import type { SuitesResponse, TestSuite } from "@/lib/types";

export async function GET(request: Request): Promise<Response> {
  await connection(); // request-bound: never prerendered or cached at build time
  try {
    const url = new URL(request.url);
    const workspaceIdParam = url.searchParams.get("workspaceId");
    const workspaceId = workspaceIdParam ? Number.parseInt(workspaceIdParam, 10) : null;
    if (workspaceIdParam !== null && Number.isNaN(workspaceId)) {
      return Response.json({ error: "workspaceId must be an integer" }, { status: 400 });
    }

    const suites = await dbQuery<TestSuite>(
      `SELECT ts.id, ts.workspace_id, ts.name, ts.script_path, ts.script_version,
              ts.description, ts.created_at,
              w.name AS workspace_name,
              count(s.id) AS session_count,
              max(s.started_at) AS latest_session_at
       FROM test_suites ts
       JOIN workspaces w ON w.id = ts.workspace_id
       LEFT JOIN test_sessions s ON s.suite_id = ts.id
       WHERE ($1::int IS NULL OR ts.workspace_id = $1)
       GROUP BY ts.id, w.name
       ORDER BY ts.name`,
      [workspaceId],
    );
    const body: SuitesResponse = { suites };
    return Response.json(body);
  } catch (err) {
    console.error("GET /api/suites failed:", err);
    return Response.json({ error: "Failed to load test suites" }, { status: 500 });
  }
}