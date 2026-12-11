import { NextRequest } from "next/server";

interface LiveEndpointTick {
  id: string;
  method: string;
  name: string;
  rps: number;
  p95: number;
  p99: number;
  errorRate: number;
  requests: number;
}

interface LiveLogEntry {
  id: string;
  time: string;
  level: "info" | "warn" | "error";
  endpoint: string;
  message: string;
}

export interface LiveTickPayload {
  tick: number;
  elapsedSec: number;
  label: string;
  stage: string;
  vus: number;
  targetVus: number;
  rps: number;
  totalRequests: number;
  totalErrors: number;
  errorRate: number;
  p50: number;
  p90: number;
  p95: number;
  p99: number;
  status2xx: number;
  status4xx: number;
  status5xx: number;
  endpoints: LiveEndpointTick[];
  thresholds: Array<{
    id: string;
    metric: string;
    rule: string;
    actual: string;
    ok: boolean;
  }>;
  log?: LiveLogEntry;
}

const PROFILES = {
  peak: { targetVus: 250, baseRps: 460, baseP95: 290, errorBias: 0.008 },
  stress: { targetVus: 500, baseRps: 820, baseP95: 440, errorBias: 0.025 },
  soak: { targetVus: 100, baseRps: 190, baseP95: 165, errorBias: 0.002 },
} as const;

export async function GET(req: NextRequest) {
  const profileKey = (req.nextUrl.searchParams.get("profile") ?? "peak") as keyof typeof PROFILES;
  const profile = PROFILES[profileKey] ?? PROFILES.peak;

  const encoder = new TextEncoder();
  let intervalId: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      let tick = 0;
      let totalRequests = 0;
      let totalErrors = 0;
      const epTotals = [0, 0, 0, 0, 0];

      const pushTick = () => {
        tick += 1;
        const mm = String(Math.floor(tick / 60)).padStart(2, "0");
        const ss = String(tick % 60).padStart(2, "0");
        const label = `${mm}:${ss}`;

        // Realistic ramp-up -> steady -> spike -> recovery cycle
        let loadFactor = 1;
        let stage = "Steady Load";
        if (tick <= 12) {
          loadFactor = Math.max(0.1, tick / 12);
          stage = "Ramp-Up";
        } else if (tick % 35 >= 22 && tick % 35 <= 27) {
          loadFactor = 1.25;
          stage = "Traffic Surge";
        }

        const jitter = 0.92 + Math.random() * 0.16;
        const vus = Math.max(1, Math.round(profile.targetVus * Math.min(1.2, loadFactor)));
        const rps = Number((profile.baseRps * loadFactor * jitter).toFixed(1));
        const reqsThisSec = Math.max(1, Math.round(rps));
        const surgePenalty = stage === "Traffic Surge" ? 1.55 : 1;

        const p50 = Number((profile.baseP95 * 0.32 * surgePenalty * jitter).toFixed(1));
        const p90 = Number((profile.baseP95 * 0.78 * surgePenalty * jitter).toFixed(1));
        const p95 = Number((profile.baseP95 * surgePenalty * jitter).toFixed(1));
        const p99 = Number((profile.baseP95 * 1.65 * surgePenalty * jitter).toFixed(1));

        const errProb = profile.errorBias * (stage === "Traffic Surge" ? 3.2 : 1);
        const errThisSec = Math.round(reqsThisSec * errProb * (0.5 + Math.random()));
        const status5xx = Math.round(errThisSec * 0.65);
        const status4xx = Math.max(0, errThisSec - status5xx);
        const status2xx = Math.max(0, reqsThisSec - errThisSec);

        totalRequests += reqsThisSec;
        totalErrors += errThisSec;
        const errorRate = totalRequests > 0 ? (totalErrors / totalRequests) * 100 : 0;

        const weights = [0.14, 0.42, 0.22, 0.12, 0.1];
        const defs = [
          { id: "ep-1", method: "POST", name: "/api/v2/checkout/confirm", latMul: 1.75, errMul: 2.8 },
          { id: "ep-2", method: "GET", name: "/api/v2/products/search", latMul: 0.72, errMul: 0.5 },
          { id: "ep-3", method: "PUT", name: "/api/v2/cart/items", latMul: 1.05, errMul: 1.1 },
          { id: "ep-4", method: "POST", name: "/api/v2/auth/token", latMul: 0.58, errMul: 0.3 },
          { id: "ep-5", method: "GET", name: "/healthz", latMul: 0.18, errMul: 0.0 },
        ];

        const endpoints: LiveEndpointTick[] = defs.map((d, idx) => {
          const epReqs = Math.max(1, Math.round(reqsThisSec * weights[idx]));
          epTotals[idx] += epReqs;
          return {
            id: d.id,
            method: d.method,
            name: d.name,
            rps: Number((rps * weights[idx]).toFixed(1)),
            p95: Number((p95 * d.latMul).toFixed(1)),
            p99: Number((p99 * d.latMul).toFixed(1)),
            errorRate: Number(Math.min(100, errorRate * d.errMul).toFixed(2)),
            requests: epTotals[idx],
          };
        });

        let log: LiveLogEntry | undefined;
        const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${tick}`;
        if (status5xx > 0) {
          log = {
            id: `log-${uid}`,
            time: label,
            level: "error",
            endpoint: "POST /api/v2/checkout/confirm",
            message: `HTTP 502 Bad Gateway (${status5xx} upstream timeouts, p99=${p99}ms)`,
          };
        } else if (stage === "Traffic Surge" && tick % 3 === 0) {
          log = {
            id: `log-${uid}`,
            time: label,
            level: "warn",
            endpoint: "PUT /api/v2/cart/items",
            message: `Latency elevated during Traffic Surge (p95=${p95}ms, VUs=${vus})`,
          };
        } else if (tick === 1) {
          log = {
            id: `log-${uid}`,
            time: label,
            level: "info",
            endpoint: "k6-runner",
            message: `Live telemetry stream connected (profile=${profileKey}, target=${profile.targetVus} VUs)`,
          };
        }

        const payload: LiveTickPayload = {
          tick,
          elapsedSec: tick,
          label,
          stage,
          vus,
          targetVus: profile.targetVus,
          rps,
          totalRequests,
          totalErrors,
          errorRate: Number(errorRate.toFixed(2)),
          p50,
          p90,
          p95,
          p99,
          status2xx,
          status4xx,
          status5xx,
          endpoints,
          thresholds: [
            { id: "t1", metric: "http_req_duration", rule: "p(95) < 500ms", actual: `${p95.toFixed(1)} ms`, ok: p95 < 500 },
            { id: "t2", metric: "http_req_duration", rule: "p(99) < 850ms", actual: `${p99.toFixed(1)} ms`, ok: p99 < 850 },
            { id: "t3", metric: "http_req_failed", rule: "rate < 2.00%", actual: `${errorRate.toFixed(2)} %`, ok: errorRate < 2 },
          ],
          log,
        };

        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          if (intervalId) clearInterval(intervalId);
        }
      };

      pushTick();
      intervalId = setInterval(pushTick, 1000);
    },
    cancel() {
      if (intervalId) clearInterval(intervalId);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
