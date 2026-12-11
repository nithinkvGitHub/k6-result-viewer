/** Typed client for the portal's REST API (all responses are JSON envelopes). */
import type {
  CompareResponse,
  ErrorsResponse,
  SessionDetailResponse,
  SessionsResponse,
  SlaResponse,
  SuitesResponse,
  TestSession,
  TimeseriesResponse,
  TransactionsResponse,
  WorkspacesResponse,
} from "./types";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = "ApiError";
  }
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // non-JSON error body; keep the generic message
    }
    throw new ApiError(message, res.status);
  }
  return (await res.json()) as T;
}

export interface SessionQuery {
  suiteId?: number | null;
  from?: string | null; // ISO date/datetime
  to?: string | null;
  status?: string | null; // PASSED | SLA_BREACH | FAILED
  buildTag?: string | null;
  limit?: number;
}

function toQuery(params: Record<string, string | number | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== "") {
      sp.set(key, String(value));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export const api = {
  workspaces(): Promise<WorkspacesResponse> {
    return getJson("/api/workspaces");
  },

  suites(workspaceId?: number | null): Promise<SuitesResponse> {
    return getJson(`/api/suites${toQuery({ workspaceId })}`);
  },

  sessions(query: SessionQuery = {}): Promise<SessionsResponse> {
    return getJson(`/api/sessions${toQuery({ ...query })}`);
  },

  session(id: number): Promise<SessionDetailResponse> {
    return getJson(`/api/sessions/${id}`);
  },

  timeseries(id: number): Promise<TimeseriesResponse> {
    return getJson(`/api/sessions/${id}/timeseries`);
  },

  transactions(id: number): Promise<TransactionsResponse> {
    return getJson(`/api/sessions/${id}/transactions`);
  },

  sla(id: number): Promise<SlaResponse> {
    return getJson(`/api/sessions/${id}/sla`);
  },

  errors(id: number): Promise<ErrorsResponse> {
    return getJson(`/api/sessions/${id}/errors`);
  },

  compare(ids: number[], baselineId: number): Promise<CompareResponse> {
    return getJson(`/api/sessions/compare${toQuery({ ids: ids.join(","), baseline: baselineId })}`);
  },
};

export type { TestSession };