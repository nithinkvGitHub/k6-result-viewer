import { connection } from "next/server";
import { dbQuery } from "@/lib/db";
import type { Workspace, WorkspacesResponse } from "@/lib/types";

export async function GET(): Promise<Response> {
  await connection(); // request-bound: never prerendered or cached at build time
  try {
    const workspaces = await dbQuery<Workspace>(
      `SELECT id, name, slug, description, created_at
       FROM workspaces
       ORDER BY name`,
    );
    const body: WorkspacesResponse = { workspaces };
    return Response.json(body);
  } catch (err) {
    console.error("GET /api/workspaces failed:", err);
    return Response.json({ error: "Failed to load workspaces" }, { status: 500 });
  }
}