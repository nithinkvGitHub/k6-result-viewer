/**
 * Deterministic demo-data generator for the k6 Performance Portal.
 *
 * Produces `seed.sql` (standalone, psql/Docker-compatible) containing:
 *   3 workspaces x 3 test suites x 8 historic sessions over the past 30 days,
 *   with realistic ramp-up / plateau / ramp-down load profiles, latency spikes
 *   at peak VUs, and deliberate regressions (SLA breaches / failures) on the
 *   newest builds so comparison reports immediately highlight bottlenecks.
 *
 * Usage: npm run db:gen   (then: npm run db:seed)
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

// ---------------------------------------------------------------------------
// Seeded RNG (mulberry32) — deterministic output across regenerations.
// ---------------------------------------------------------------------------
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261211);
const rand = (min: number, max: number) => min + rng() * (max - min);
const randInt = (min: number, max: number) => Math.floor(rand(min, max + 1));
const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];

// ---------------------------------------------------------------------------
// SQL helpers
// ---------------------------------------------------------------------------
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const n = (v: number, dp = 2) => v.toFixed(dp);
const iso = (d: Date) => d.toISOString();

// ---------------------------------------------------------------------------
// Domain model
// ---------------------------------------------------------------------------
interface TxTemplate {
  kind: "GROUP" | "ENDPOINT";
  name: string;
  method: string | null;
  url: string | null;
  weight: number; // share of total requests
  baseMs: number; // baseline response time at design load
}

interface ErrorTemplate {
  status: number | null;
  endpoint: string;
  message: string;
}

interface SuiteTemplate {
  name: string;
  scriptPath: string;
  description: string;
  peakVus: number;
  baseMs: number; // session-wide baseline RT (calibrated so healthy builds pass SLAs)
  rpsPerVu: number; // iterations/sec per VU at plateau
  durationSec: number;
  p95TargetMs: number;
  p99TargetMs: number;
  avgTargetMs: number;
  rpsTarget: number;
  respKb: number;
  reqKb: number;
  environments: string[];
  targetHost: string;
  transactions: TxTemplate[];
  errorTemplates: ErrorTemplate[];
  regressionFrom: number; // session index (0=oldest) from which builds regress
  failAt: number | null; // session index that hard-fails (null = none)
}

interface WorkspaceTemplate {
  name: string;
  slug: string;
  description: string;
  suites: SuiteTemplate[];
}

const CHECK_NAMES = [
  "status is 200",
  "content-type is application/json",
  "body contains expected schema fields",
  "response time under 800ms",
  "no server errors in body",
];

const WORKSPACES: WorkspaceTemplate[] = [
  {
    name: "Core Banking API",
    slug: "core-banking-api",
    description: "Retail banking REST API: accounts, payments, ledger sync.",
    suites: [
      {
        name: "01_Account_Inquiry_Peak_Load",
        scriptPath: "k6/scripts/account_inquiry_peak.js",
        description: "Peak-hour account inquiry load against the accounts service.",
        peakVus: 300,
        baseMs: 62,
        rpsPerVu: 0.9,
        durationSec: 1200,
        p95TargetMs: 180,
        p99TargetMs: 320,
        avgTargetMs: 110,
        rpsTarget: 200,
        respKb: 24,
        reqKb: 1.2,
        environments: ["staging", "perf-lab"],
        targetHost: "https://accounts.api.corebank.internal",
        transactions: [
          { kind: "GROUP", name: "Account Inquiry Flow", method: null, url: null, weight: 0.22, baseMs: 95 },
          { kind: "ENDPOINT", name: "GET /api/v1/accounts/{id}", method: "GET", url: "/api/v1/accounts/{id}", weight: 0.3, baseMs: 58 },
          { kind: "ENDPOINT", name: "GET /api/v1/accounts/{id}/balance", method: "GET", url: "/api/v1/accounts/{id}/balance", weight: 0.24, baseMs: 42 },
          { kind: "ENDPOINT", name: "GET /api/v1/transactions/history", method: "GET", url: "/api/v1/transactions/history", weight: 0.14, baseMs: 120 },
          { kind: "GROUP", name: "Statement Download", method: null, url: null, weight: 0.1, baseMs: 210 },
        ],
        errorTemplates: [
          { status: 500, endpoint: "GET /api/v1/transactions/history", message: "internal server error: cursor exhausted" },
          { status: 504, endpoint: "GET /api/v1/transactions/history", message: "gateway timeout: upstream ledger-service did not respond" },
          { status: 429, endpoint: "GET /api/v1/accounts/{id}", message: "rate limit exceeded for tenant" },
          { status: 401, endpoint: "GET /api/v1/accounts/{id}", message: "token expired" },
        ],
        regressionFrom: 6,
        failAt: null,
      },
      {
        name: "02_Payment_Transfer_Stress",
        scriptPath: "k6/scripts/payment_transfer_stress.js",
        description: "Stress test driving payment transfers to saturation.",
        peakVus: 160,
        baseMs: 140,
        rpsPerVu: 0.55,
        durationSec: 1500,
        p95TargetMs: 420,
        p99TargetMs: 750,
        avgTargetMs: 260,
        rpsTarget: 65,
        respKb: 12,
        reqKb: 2.4,
        environments: ["perf-lab"],
        targetHost: "https://payments.api.corebank.internal",
        transactions: [
          { kind: "GROUP", name: "Transfer Flow", method: null, url: null, weight: 0.25, baseMs: 260 },
          { kind: "ENDPOINT", name: "POST /api/v1/transfers", method: "POST", url: "/api/v1/transfers", weight: 0.34, baseMs: 210 },
          { kind: "ENDPOINT", name: "GET /api/v1/transfers/{id}/status", method: "GET", url: "/api/v1/transfers/{id}/status", weight: 0.18, baseMs: 65 },
          { kind: "ENDPOINT", name: "POST /api/v1/transfers/validate", method: "POST", url: "/api/v1/transfers/validate", weight: 0.13, baseMs: 95 },
          { kind: "ENDPOINT", name: "GET /api/v1/limits/daily", method: "GET", url: "/api/v1/limits/daily", weight: 0.1, baseMs: 48 },
        ],
        errorTemplates: [
          { status: 500, endpoint: "POST /api/v1/transfers", message: "null pointer in transfer-router (build regression)" },
          { status: 503, endpoint: "POST /api/v1/transfers", message: "service unavailable: payment-orchestrator saturated" },
          { status: 504, endpoint: "POST /api/v1/transfers", message: "context deadline exceeded" },
          { status: 422, endpoint: "POST /api/v1/transfers/validate", message: "validation failed: insufficient balance" },
        ],
        regressionFrom: 6,
        failAt: 7,
      },
      {
        name: "03_Ledger_Sync_Soak",
        scriptPath: "k6/scripts/ledger_sync_soak.js",
        description: "30-minute soak of the ledger synchronization pipeline.",
        peakVus: 80,
        baseMs: 73,
        rpsPerVu: 0.7,
        durationSec: 1800,
        p95TargetMs: 220,
        p99TargetMs: 400,
        avgTargetMs: 140,
        rpsTarget: 42,
        respKb: 40,
        reqKb: 1.8,
        environments: ["staging"],
        targetHost: "https://ledger.api.corebank.internal",
        transactions: [
          { kind: "GROUP", name: "Ledger Sync Batch", method: null, url: null, weight: 0.3, baseMs: 150 },
          { kind: "ENDPOINT", name: "POST /api/v1/ledger/sync", method: "POST", url: "/api/v1/ledger/sync", weight: 0.3, baseMs: 110 },
          { kind: "ENDPOINT", name: "GET /api/v1/ledger/checkpoints", method: "GET", url: "/api/v1/ledger/checkpoints", weight: 0.2, baseMs: 52 },
          { kind: "ENDPOINT", name: "POST /api/v1/ledger/reconcile", method: "POST", url: "/api/v1/ledger/reconcile", weight: 0.2, baseMs: 95 },
        ],
        errorTemplates: [
          { status: 500, endpoint: "POST /api/v1/ledger/sync", message: "conflict: checkpoint version mismatch" },
          { status: 504, endpoint: "POST /api/v1/ledger/reconcile", message: "gateway timeout during reconcile window" },
          { status: 409, endpoint: "POST /api/v1/ledger/sync", message: "concurrent sync in progress" },
        ],
        regressionFrom: 7,
        failAt: null,
      },
    ],
  },
  {
    name: "E-Commerce Checkout",
    slug: "e-commerce-checkout",
    description: "Storefront checkout, payment gateway and auth token APIs.",
    suites: [
      {
        name: "01_Checkout_Peak_Load",
        scriptPath: "k6/scripts/checkout_peak_load.js",
        description: "Black-friday style peak load on the checkout funnel.",
        peakVus: 400,
        baseMs: 83,
        rpsPerVu: 1.0,
        durationSec: 1200,
        p95TargetMs: 250,
        p99TargetMs: 450,
        avgTargetMs: 160,
        rpsTarget: 290,
        respKb: 32,
        reqKb: 1.6,
        environments: ["staging", "prod-like"],
        targetHost: "https://checkout.shop.internal",
        transactions: [
          { kind: "GROUP", name: "Checkout Flow", method: null, url: null, weight: 0.2, baseMs: 190 },
          { kind: "ENDPOINT", name: "POST /api/v2/checkout", method: "POST", url: "/api/v2/checkout", weight: 0.26, baseMs: 165 },
          { kind: "ENDPOINT", name: "GET /api/v2/cart", method: "GET", url: "/api/v2/cart", weight: 0.2, baseMs: 72 },
          { kind: "ENDPOINT", name: "POST /api/v2/cart/items", method: "POST", url: "/api/v2/cart/items", weight: 0.14, baseMs: 98 },
          { kind: "ENDPOINT", name: "GET /api/v2/products/{id}", method: "GET", url: "/api/v2/products/{id}", weight: 0.12, baseMs: 55 },
          { kind: "GROUP", name: "Payment Authorization", method: null, url: null, weight: 0.08, baseMs: 320 },
        ],
        errorTemplates: [
          { status: 504, endpoint: "POST /api/v2/checkout", message: "gateway timeout: pricing-service slow path" },
          { status: 500, endpoint: "POST /api/v2/checkout", message: "internal error: inventory reservation failed" },
          { status: 503, endpoint: "POST /api/v2/cart/items", message: "service unavailable: cart-shard rebalancing" },
          { status: 429, endpoint: "GET /api/v2/products/{id}", message: "rate limit exceeded" },
          { status: 401, endpoint: "GET /api/v2/cart", message: "session token expired" },
        ],
        regressionFrom: 6,
        failAt: null,
      },
      {
        name: "02_Payment_Gateway_Stress",
        scriptPath: "k6/scripts/payment_gateway_stress.js",
        description: "Stress the payment gateway authorization path to breaking point.",
        peakVus: 200,
        baseMs: 167,
        rpsPerVu: 0.6,
        durationSec: 1500,
        p95TargetMs: 500,
        p99TargetMs: 900,
        avgTargetMs: 300,
        rpsTarget: 90,
        respKb: 10,
        reqKb: 2.8,
        environments: ["perf-lab"],
        targetHost: "https://paygw.shop.internal",
        transactions: [
          { kind: "GROUP", name: "Payment Authorization", method: null, url: null, weight: 0.3, baseMs: 340 },
          { kind: "ENDPOINT", name: "POST /api/v2/payments/authorize", method: "POST", url: "/api/v2/payments/authorize", weight: 0.32, baseMs: 280 },
          { kind: "ENDPOINT", name: "POST /api/v2/payments/capture", method: "POST", url: "/api/v2/payments/capture", weight: 0.16, baseMs: 190 },
          { kind: "ENDPOINT", name: "GET /api/v2/payments/{id}", method: "GET", url: "/api/v2/payments/{id}", weight: 0.12, baseMs: 60 },
          { kind: "ENDPOINT", name: "POST /api/v2/refunds", method: "POST", url: "/api/v2/refunds", weight: 0.1, baseMs: 150 },
        ],
        errorTemplates: [
          { status: 504, endpoint: "POST /api/v2/payments/authorize", message: "upstream acquirer timeout (context deadline exceeded)" },
          { status: 502, endpoint: "POST /api/v2/payments/authorize", message: "bad gateway: acquirer connection reset" },
          { status: 500, endpoint: "POST /api/v2/payments/capture", message: "capture failed: settlement journal write error" },
          { status: 402, endpoint: "POST /api/v2/payments/authorize", message: "payment declined by issuer" },
        ],
        regressionFrom: 7,
        failAt: null,
      },
      {
        name: "03_Auth_Token_Soak",
        scriptPath: "k6/scripts/auth_token_soak.js",
        description: "Long soak of token issuance and refresh under steady load.",
        peakVus: 120,
        baseMs: 47,
        rpsPerVu: 1.2,
        durationSec: 1800,
        p95TargetMs: 140,
        p99TargetMs: 260,
        avgTargetMs: 85,
        rpsTarget: 105,
        respKb: 6,
        reqKb: 1.1,
        environments: ["staging"],
        targetHost: "https://auth.shop.internal",
        transactions: [
          { kind: "ENDPOINT", name: "POST /api/v2/auth/token", method: "POST", url: "/api/v2/auth/token", weight: 0.34, baseMs: 88 },
          { kind: "ENDPOINT", name: "POST /api/v2/auth/refresh", method: "POST", url: "/api/v2/auth/refresh", weight: 0.26, baseMs: 52 },
          { kind: "ENDPOINT", name: "GET /api/v2/auth/introspect", method: "GET", url: "/api/v2/auth/introspect", weight: 0.22, baseMs: 34 },
          { kind: "ENDPOINT", name: "POST /api/v2/auth/revoke", method: "POST", url: "/api/v2/auth/revoke", weight: 0.18, baseMs: 45 },
        ],
        errorTemplates: [
          { status: 401, endpoint: "POST /api/v2/auth/token", message: "invalid client credentials" },
          { status: 429, endpoint: "POST /api/v2/auth/refresh", message: "refresh rate limit exceeded" },
          { status: 500, endpoint: "POST /api/v2/auth/token", message: "signing key rotation race" },
        ],
        regressionFrom: 7,
        failAt: null,
      },
    ],
  },
  {
    name: "Identity & Auth Service",
    slug: "identity-auth-service",
    description: "Enterprise identity platform: login bursts, refresh stress, OIDC federation.",
    suites: [
      {
        name: "01_Login_Burst_Load",
        scriptPath: "k6/scripts/login_burst_load.js",
        description: "Burst load on password + MFA login endpoints.",
        peakVus: 500,
        baseMs: 67,
        rpsPerVu: 0.8,
        durationSec: 900,
        p95TargetMs: 200,
        p99TargetMs: 380,
        avgTargetMs: 125,
        rpsTarget: 300,
        respKb: 8,
        reqKb: 1.9,
        environments: ["staging", "perf-lab"],
        targetHost: "https://id.company.internal",
        transactions: [
          { kind: "GROUP", name: "Login Flow", method: null, url: null, weight: 0.3, baseMs: 140 },
          { kind: "ENDPOINT", name: "POST /oauth/v1/token", method: "POST", url: "/oauth/v1/token", weight: 0.28, baseMs: 110 },
          { kind: "ENDPOINT", name: "POST /oauth/v1/introspect", method: "POST", url: "/oauth/v1/introspect", weight: 0.16, baseMs: 48 },
          { kind: "ENDPOINT", name: "GET /oauth/v1/.well-known/openid-configuration", method: "GET", url: "/oauth/v1/.well-known/openid-configuration", weight: 0.1, baseMs: 22 },
          { kind: "ENDPOINT", name: "POST /oauth/v1/mfa/verify", method: "POST", url: "/oauth/v1/mfa/verify", weight: 0.16, baseMs: 130 },
        ],
        errorTemplates: [
          { status: 401, endpoint: "POST /oauth/v1/token", message: "invalid_grant: password incorrect" },
          { status: 429, endpoint: "POST /oauth/v1/token", message: "too many attempts: lockout protection triggered" },
          { status: 503, endpoint: "POST /oauth/v1/mfa/verify", message: "mfa-service unavailable during failover" },
          { status: 500, endpoint: "POST /oauth/v1/introspect", message: "token store read timeout" },
        ],
        regressionFrom: 6,
        failAt: null,
      },
      {
        name: "02_Token_Refresh_Stress",
        scriptPath: "k6/scripts/token_refresh_stress.js",
        description: "Stress refresh-token rotation at high concurrency.",
        peakVus: 260,
        baseMs: 53,
        rpsPerVu: 1.1,
        durationSec: 1200,
        p95TargetMs: 160,
        p99TargetMs: 300,
        avgTargetMs: 95,
        rpsTarget: 215,
        respKb: 5,
        reqKb: 1.3,
        environments: ["perf-lab"],
        targetHost: "https://id.company.internal",
        transactions: [
          { kind: "ENDPOINT", name: "POST /oauth/v1/refresh", method: "POST", url: "/oauth/v1/refresh", weight: 0.4, baseMs: 75 },
          { kind: "ENDPOINT", name: "POST /oauth/v1/revoke", method: "POST", url: "/oauth/v1/revoke", weight: 0.22, baseMs: 55 },
          { kind: "ENDPOINT", name: "GET /oauth/v1/userinfo", method: "GET", url: "/api/v1/userinfo", weight: 0.22, baseMs: 40 },
          { kind: "ENDPOINT", name: "POST /oauth/v1/par", method: "POST", url: "/oauth/v1/par", weight: 0.16, baseMs: 62 },
        ],
        errorTemplates: [
          { status: 400, endpoint: "POST /oauth/v1/refresh", message: "invalid_grant: refresh token already rotated" },
          { status: 429, endpoint: "POST /oauth/v1/refresh", message: "refresh throttling engaged" },
          { status: 500, endpoint: "POST /oauth/v1/par", message: "pushed authorization request store error" },
        ],
        regressionFrom: 7,
        failAt: null,
      },
      {
        name: "03_OIDC_Federation_Soak",
        scriptPath: "k6/scripts/oidc_federation_soak.js",
        description: "Soak test of OIDC federation against partner IdPs.",
        peakVus: 130,
        baseMs: 93,
        rpsPerVu: 0.65,
        durationSec: 1800,
        p95TargetMs: 280,
        p99TargetMs: 520,
        avgTargetMs: 160,
        rpsTarget: 62,
        respKb: 14,
        reqKb: 2.2,
        environments: ["staging"],
        targetHost: "https://federation.company.internal",
        transactions: [
          { kind: "GROUP", name: "Federation Login", method: null, url: null, weight: 0.26, baseMs: 180 },
          { kind: "ENDPOINT", name: "GET /federation/sso/authorize", method: "GET", url: "/federation/sso/authorize", weight: 0.2, baseMs: 95 },
          { kind: "ENDPOINT", name: "POST /federation/sso/callback", method: "POST", url: "/federation/sso/callback", weight: 0.2, baseMs: 130 },
          { kind: "ENDPOINT", name: "GET /federation/metadata", method: "GET", url: "/federation/metadata", weight: 0.14, baseMs: 35 },
          { kind: "ENDPOINT", name: "POST /federation/jwks/rotate", method: "POST", url: "/federation/jwks/rotate", weight: 0.2, baseMs: 88 },
        ],
        errorTemplates: [
          { status: 504, endpoint: "POST /federation/sso/callback", message: "partner IdP did not respond (context deadline exceeded)" },
          { status: 502, endpoint: "GET /federation/sso/authorize", message: "bad gateway: IdP metadata fetch failed" },
          { status: 400, endpoint: "POST /federation/sso/callback", message: "state parameter mismatch" },
        ],
        regressionFrom: 7,
        failAt: null,
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------
const NOW = new Date();
const DAY = 86_400_000;
const BUCKET = 10; // seconds per timeseries bucket

function buildTag(i: number): string {
  const minor = 8 + i;
  const patch = i % 3;
  const rc = i >= 6 ? `-rc${1 + (i % 2)}` : "";
  return `v2.${minor}.${patch}${rc}`;
}

interface TsPoint {
  t: number;
  vus: number;
  reqs: number;
  failed: number;
  s2: number;
  s4: number;
  s5: number;
  avg: number;
  p90: number;
  p95: number;
  p99: number;
  rxBps: number;
  txBps: number;
}

interface SessionAgg {
  totalReqs: number;
  totalFailed: number;
  avgRt: number;
  p90: number;
  p95: number;
  p99: number;
  rxBytes: number;
  txBytes: number;
}

interface GeneratedSession {
  sessionId: number;
  buildTag: string;
  status: "PASSED" | "SLA_BREACH" | "FAILED";
  startedAt: Date;
  durationSec: number;
  peakVus: number;
  environment: string;
  targetHost: string;
  scriptVersion: string;
  loadGenerators: number;
  points: TsPoint[];
  agg: SessionAgg;
}

/** Robust percentile: index into a sorted ascending copy. */
function pct(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

function generateSession(suite: SuiteTemplate, i: number, sessionId: number): GeneratedSession {
  const nBuckets = Math.max(30, Math.round(suite.durationSec / BUCKET));
  const durationSec = nBuckets * BUCKET;
  const peakVus = Math.round(suite.peakVus * rand(0.92, 1.08));
  const regressed = i >= suite.regressionFrom;
  const failed = i === suite.failAt;

  // Spread this suite's sessions across the last ~28 days, oldest first.
  const daysAgo = 28 - i * 3.9 + rand(-0.5, 0.5);
  const startedAt = new Date(NOW.getTime() - daysAgo * DAY);
  startedAt.setUTCHours(randInt(1, 8), randInt(0, 59), randInt(0, 59), 0);
  // Guard: never schedule in the future (UTC hour adjustment can overshoot).
  if (startedAt.getTime() > NOW.getTime() - 3_600_000) {
    startedAt.setTime(startedAt.getTime() - DAY);
  }

  const rampN = Math.max(4, Math.round(nBuckets * 0.12));
  const downN = Math.max(3, Math.round(nBuckets * 0.08));
  const regressionFactor = regressed ? rand(1.4, 1.8) : 1;
  const errorFactor = failed
    ? rand(0.06, 0.12)
    : regressed
      ? rand(0.004, 0.012)
      : rand(0.0008, 0.003);

  // Latency spike windows (more frequent and more severe on bad builds).
  // Healthy-build spikes are kept short so they stay visible on charts without
  // dominating the trimmed session percentiles.
  const spikeCount = failed ? randInt(3, 5) : regressed ? randInt(2, 4) : randInt(1, 2);
  const spikes: { start: number; len: number; mult: number }[] = [];
  for (let s = 0; s < spikeCount; s++) {
    spikes.push({
      start: randInt(rampN, nBuckets - downN - 4),
      len: randInt(failed || regressed ? 2 : 1, failed ? 4 : regressed ? 3 : 2),
      mult: rand(failed ? 2.5 : regressed ? 2.2 : 1.6, failed ? 4.2 : regressed ? 3.2 : 2.2),
    });
  }

  const points: TsPoint[] = [];
  let totalReqs = 0;
  let totalFailed = 0;
  let rtWeightedSum = 0;
  let rxBytes = 0;
  let txBytes = 0;
  const p90Arr: number[] = [];
  const p95Arr: number[] = [];
  const p99Arr: number[] = [];

  for (let b = 0; b < nBuckets; b++) {
    const t = b * BUCKET;
    // Load profile: ramp-up -> steady-state plateau -> ramp-down.
    let vus: number;
    if (b < rampN) {
      vus = peakVus * (b / rampN) * rand(0.96, 1.04);
    } else if (b >= nBuckets - downN) {
      const frac = (nBuckets - downN - b) / downN;
      vus = peakVus * Math.max(0, frac) * rand(0.96, 1.04);
    } else {
      vus = peakVus * rand(0.985, 1.015);
    }
    vus = Math.max(0, vus);
    const vuRatio = peakVus > 0 ? vus / peakVus : 0;

    // Requests in this bucket, and the error rate driving status-code splits.
    const reqs = Math.round(vus * suite.rpsPerVu * BUCKET * rand(0.95, 1.05));
    let errRate = errorFactor * rand(0.6, 1.5);
    for (const sp of spikes) {
      if (b >= sp.start && b < sp.start + sp.len) {
        errRate = Math.max(errRate, errorFactor * rand(4, failed ? 14 : 8));
      }
    }
    const failedReq = Math.round(reqs * errRate);
    const s5 = Math.round(failedReq * (failed ? 0.72 : 0.45));
    const s4 = Math.round(failedReq * (failed ? 0.2 : 0.4) + reqs * rand(0.0005, 0.002));
    const s2 = Math.max(0, reqs - s5 - s4);

    // Response time: baseline x queueing factor (load^3) x regression x spikes.
    const loadFactor = 1 + 0.35 * Math.pow(vuRatio, 3);
    let spikeMult = 1;
    for (const sp of spikes) {
      if (b >= sp.start && b < sp.start + sp.len) spikeMult = Math.max(spikeMult, sp.mult);
    }
    const avg = Math.max(8, suite.baseMs * loadFactor * regressionFactor * spikeMult * rand(0.94, 1.06) + rand(-4, 6));
    const p90 = avg * rand(1.32, 1.48);
    const p95 = Math.max(p90 * 1.05, avg * rand(1.6, 1.82));
    const p99 = Math.max(p95 * 1.08, avg * rand(2.1, 2.7));

    const rxBps = (reqs / BUCKET) * suite.respKb * 1024 * rand(0.9, 1.1);
    const txBps = (reqs / BUCKET) * suite.reqKb * 1024 * rand(0.9, 1.1);

    totalReqs += reqs;
    totalFailed += failedReq;
    rtWeightedSum += avg * reqs;
    rxBytes += rxBps * BUCKET;
    txBytes += txBps * BUCKET;
    p90Arr.push(p90);
    p95Arr.push(p95);
    p99Arr.push(p99);

    points.push({
      t,
      vus: Math.round(vus * 100) / 100,
      reqs,
      failed: failedReq,
      s2,
      s4,
      s5,
      avg: Math.round(avg * 100) / 100,
      p90: Math.round(p90 * 100) / 100,
      p95: Math.round(p95 * 100) / 100,
      p99: Math.round(p99 * 100) / 100,
      rxBps: Math.round(rxBps),
      txBps: Math.round(txBps),
    });
  }

  const sortAsc = (arr: number[]) => [...arr].sort((a, b) => a - b);
  // Robust session percentiles: trimmed percentiles of the bucket distribution
  // keep transient spike buckets from dominating the summary numbers.
  const agg: SessionAgg = {
    totalReqs,
    totalFailed,
    avgRt: totalReqs > 0 ? rtWeightedSum / totalReqs : 0,
    p90: pct(sortAsc(p90Arr), 92),
    p95: pct(sortAsc(p95Arr), 92),
    p99: pct(sortAsc(p99Arr), 95),
    rxBytes,
    txBytes,
  };

  return {
    sessionId,
    buildTag: buildTag(i),
    status: "PASSED", // refined below from SLA verdicts
    startedAt,
    durationSec,
    peakVus,
    environment: pick(suite.environments),
    targetHost: suite.targetHost,
    scriptVersion: buildTag(i).replace(/-rc\d+$/, ""),
    loadGenerators: randInt(2, 6),
    points,
    agg,
  };
}

interface SlaRow {
  metric: string;
  op: "<" | ">=";
  target: number;
  unit: string;
  actual: number;
  margin: number;
  verdict: "PASS" | "BREACH";
}

function makeSla(suite: SuiteTemplate, s: GeneratedSession): SlaRow[] {
  const errRatePct = s.agg.totalReqs > 0 ? (s.agg.totalFailed / s.agg.totalReqs) * 100 : 0;
  const throughputRps = s.agg.totalReqs / s.durationSec;
  const mk = (metric: string, op: "<" | ">=", target: number, unit: string, actual: number): SlaRow => {
    const margin = op === "<" ? ((target - actual) / target) * 100 : ((actual - target) / target) * 100;
    const ok = op === "<" ? actual <= target : actual >= target;
    return { metric, op, target, unit, actual, margin, verdict: ok ? "PASS" : "BREACH" };
  };
  return [
    mk("http_req_duration p(95)", "<", suite.p95TargetMs, "ms", s.agg.p95),
    mk("http_req_duration avg", "<", suite.avgTargetMs, "ms", s.agg.avgRt),
    mk("http_req_duration p(99)", "<", suite.p99TargetMs, "ms", s.agg.p99),
    mk("http_req_failed rate", "<", 0.5, "%", errRatePct),
    mk("http_reqs throughput", ">=", suite.rpsTarget, "req/s", throughputRps),
  ];
}

// ---------------------------------------------------------------------------
// Emit seed.sql
// ---------------------------------------------------------------------------
const out: string[] = [];
out.push("-- =================================================================-----------");
out.push("-- k6 Performance Portal — demo dataset (generated by scripts/generate-seed.ts)");
out.push("-- 3 workspaces x 3 suites x 8 sessions over the past 30 days, with realistic");
out.push("-- load profiles and deliberate regressions on the newest builds.");
out.push("-- Regenerate with: npm run db:gen   |   Apply with: npm run db:seed");
out.push("-- =================================================================-----------");
out.push("");
out.push("BEGIN;");
out.push("");
out.push("TRUNCATE session_errors, session_checks, session_slas, session_transactions,");
out.push("         session_timeseries, test_sessions, test_suites, workspaces RESTART IDENTITY CASCADE;");
out.push("");

// Workspaces (explicit ids for cross-referencing).
WORKSPACES.forEach((ws, wi) => {
  out.push(
    `INSERT INTO workspaces (id, name, slug, description, created_at) VALUES (${wi + 1}, ${q(ws.name)}, ${q(ws.slug)}, ${q(ws.description)}, ${q(iso(NOW))});`,
  );
});
out.push("");

// Suites.
const suiteMeta: { wsIdx: number; suite: SuiteTemplate; id: number }[] = [];
WORKSPACES.forEach((ws, wi) => {
  ws.suites.forEach((suite, si) => {
    suiteMeta.push({ wsIdx: wi, suite, id: wi * 3 + si + 1 });
  });
});
out.push("INSERT INTO test_suites (id, workspace_id, name, script_path, script_version, description, created_at) VALUES");
out.push(
  suiteMeta
    .map((m, idx) => {
      const row = `  (${m.id}, ${m.wsIdx + 1}, ${q(m.suite.name)}, ${q(m.suite.scriptPath)}, ${q(buildTag(7).replace(/-rc\d+$/, ""))}, ${q(m.suite.description)}, ${q(iso(NOW))})`;
      return row + (idx === suiteMeta.length - 1 ? ";" : ",");
    })
    .join("\n"),
);
out.push("");

// Sessions + child rows.
let sessionIdCounter = 0;
const statusTally = { PASSED: 0, SLA_BREACH: 0, FAILED: 0 };

suiteMeta.forEach((m) => {
  for (let i = 0; i < 8; i++) {
    sessionIdCounter++;
    const s = generateSession(m.suite, i, sessionIdCounter);
    const slas = makeSla(m.suite, s);

    // Derive status from measured SLA outcomes (+ scripted hard failure).
    const anyBreach = slas.some((x) => x.verdict === "BREACH");
    if (i === m.suite.failAt) s.status = "FAILED";
    else if (anyBreach) s.status = "SLA_BREACH";
    else s.status = "PASSED";
    statusTally[s.status]++;

    const errRatePct = s.agg.totalReqs > 0 ? (s.agg.totalFailed / s.agg.totalReqs) * 100 : 0;
    const throughputRps = s.agg.totalReqs / s.durationSec;
    const receivedMb = s.agg.rxBytes / (1024 * 1024);
    const sentMb = s.agg.txBytes / (1024 * 1024);
    const breached = slas.filter((x) => x.verdict === "BREACH");
    const slaVerdict =
      s.status === "FAILED"
        ? "FAIL — execution aborted with elevated error rate"
        : s.status === "SLA_BREACH"
          ? `BREACH — ${breached.map((b) => b.metric).join(", ")} exceeded`
          : "PASS — all SLA thresholds met";

    // ---- session row ----
    out.push(
      `INSERT INTO test_sessions (id, suite_id, build_tag, status, sla_verdict, environment, target_host, script_version, load_generators, started_at, duration_seconds, peak_vus, total_requests, throughput_rps, avg_response_time_ms, p90_response_time_ms, p95_response_time_ms, p99_response_time_ms, error_rate_pct, received_mb, sent_mb) VALUES`,
    );
    out.push(
      `  (${s.sessionId}, ${m.id}, ${q(s.buildTag)}, ${q(s.status)}, ${q(slaVerdict)}, ${q(s.environment)}, ${q(s.targetHost)}, ${q(s.scriptVersion)}, ${s.loadGenerators}, ${q(iso(s.startedAt))}, ${s.durationSec}, ${s.peakVus}, ${s.agg.totalReqs}, ${n(throughputRps)}, ${n(s.agg.avgRt)}, ${n(s.agg.p90)}, ${n(s.agg.p95)}, ${n(s.agg.p99)}, ${n(errRatePct, 3)}, ${n(receivedMb)}, ${n(sentMb)});`,
    );
    out.push("");

    // ---- timeseries (chunked multi-row INSERTs) ----
    const tsRows = s.points.map(
      (p) =>
        `  (${s.sessionId}, ${p.t}, ${BUCKET}, ${n(p.vus)}, ${n(p.reqs / BUCKET)}, ${n(p.failed / BUCKET)}, ${n(p.avg)}, ${n(p.p90)}, ${n(p.p95)}, ${n(p.p99)}, ${p.s2}, ${p.s4}, ${p.s5}, ${n(p.rxBps / 1024 / 1024, 3)}, ${n(p.txBps / 1024 / 1024, 3)})`,
    );
    for (let c = 0; c < tsRows.length; c += 300) {
      out.push(
        `INSERT INTO session_timeseries (session_id, elapsed_seconds, bucket_seconds, vus, http_reqs_rate, failed_rate, avg_rt_ms, p90_rt_ms, p95_rt_ms, p99_rt_ms, status_2xx, status_4xx, status_5xx, received_mbps, sent_mbps) VALUES`,
      );
      out.push(tsRows.slice(c, c + 300).join(",\n") + ";");
    }
    out.push("");

    // ---- transactions (fixed pool per suite -> comparable across sessions) ----
    const txRows = m.suite.transactions.map((tx) => {
      const share = tx.weight * rand(0.92, 1.08);
      const txReqs = Math.round(s.agg.totalReqs * share);
      const errShare = (errRatePct / 100) * rand(0.7, 1.4);
      const fail = Math.round(txReqs * errShare);
      const pass = Math.max(0, txReqs - fail);
      const loadAvg = s.agg.avgRt * (tx.baseMs / m.suite.baseMs);
      const min = loadAvg * rand(0.55, 0.7);
      const median = loadAvg * rand(0.8, 0.9);
      const p90 = loadAvg * rand(1.35, 1.5);
      const p95 = loadAvg * rand(1.62, 1.85);
      const p99 = loadAvg * rand(2.2, 2.6);
      const max = loadAvg * rand(3.2, 4.5);
      const stddev = loadAvg * rand(0.28, 0.42);
      // Inline mini-chart data: 24 samples of this transaction's RT curve.
      const trendPts = 24;
      const trend = Array.from({ length: trendPts }, (_, k) => {
        const frac = k / (trendPts - 1);
        const bucketIdx = Math.min(s.points.length - 1, Math.round(frac * (s.points.length - 1)));
        const p = s.points[bucketIdx];
        const factor = tx.baseMs / m.suite.baseMs;
        return {
          t: p.t,
          avg: Math.round(p.avg * factor * rand(0.92, 1.08) * 100) / 100,
          p95: Math.round(p.p95 * factor * rand(0.92, 1.08) * 100) / 100,
        };
      });
      return `  (${s.sessionId}, ${q(tx.kind)}, ${q(tx.name)}, ${tx.method ? q(tx.method) : "NULL"}, ${tx.url ? q(tx.url) : "NULL"}, ${pass}, ${fail}, ${n(min)}, ${n(loadAvg)}, ${n(median)}, ${n(p90)}, ${n(p95)}, ${n(p99)}, ${n(max)}, ${n(stddev)}, ${n((fail / Math.max(1, txReqs)) * 100, 3)}, ${q(JSON.stringify(trend))}::jsonb)`;
    });
    out.push(
      "INSERT INTO session_transactions (session_id, kind, name, method, url, pass_count, fail_count, min_ms, avg_ms, median_ms, p90_ms, p95_ms, p99_ms, max_ms, stddev_ms, error_pct, trend) VALUES",
    );
    out.push(txRows.join(",\n") + ";");
    out.push("");

    // ---- SLAs ----
    const slaRows = slas.map(
      (x) =>
        `  (${s.sessionId}, ${q(x.metric)}, ${q(x.op)}, ${n(x.target, 3)}, ${q(x.unit)}, ${n(x.actual, 3)}, ${n(x.margin)}, ${q(x.verdict)})`,
    );
    out.push(
      "INSERT INTO session_slas (session_id, metric, operator, target_value, target_unit, actual_value, margin_pct, verdict) VALUES",
    );
    out.push(slaRows.join(",\n") + ";");
    out.push("");

    // ---- checks ----
    const checkRows = CHECK_NAMES.map((cname, ci) => {
      const badCheck =
        s.status === "FAILED" ? ci === 0 || ci === 4 : s.status === "SLA_BREACH" && ci === 3 && rng() < 0.5;
      const rate = badCheck ? rand(0.72, 0.9) : rand(0.985, 0.9999);
      const pass = Math.round(s.agg.totalReqs * rate);
      const fail = Math.max(0, s.agg.totalReqs - pass);
      return `  (${s.sessionId}, ${q(cname)}, ${pass}, ${fail}, ${n((pass / Math.max(1, pass + fail)) * 100)})`;
    });
    out.push("INSERT INTO session_checks (session_id, check_name, pass_count, fail_count, pass_rate_pct) VALUES");
    out.push(checkRows.join(",\n") + ";");
    out.push("");

    // ---- errors ----
    const errCount = s.status === "FAILED" ? randInt(5, 7) : s.status === "SLA_BREACH" ? randInt(3, 5) : randInt(2, 3);
    const templates = [...m.suite.errorTemplates]
      .sort(() => rng() - 0.5)
      .slice(0, Math.min(errCount, m.suite.errorTemplates.length));
    const errRows = templates.map((tpl) => {
      const share = rand(0.08, 0.4);
      const freq = Math.max(1, Math.round(s.agg.totalFailed * share));
      const first = new Date(s.startedAt.getTime() + rand(0.02, 0.3) * s.durationSec * 1000);
      const last = new Date(s.startedAt.getTime() + rand(0.6, 0.98) * s.durationSec * 1000);
      return `  (${s.sessionId}, ${tpl.status === null ? "NULL" : tpl.status}, ${q(tpl.endpoint)}, ${q(tpl.message)}, ${q(iso(first))}, ${q(iso(last))}, ${freq})`;
    });
    if (errRows.length > 0) {
      out.push(
        "INSERT INTO session_errors (session_id, http_status, endpoint, error_message, first_occurrence, last_occurrence, frequency) VALUES",
      );
      out.push(errRows.join(",\n") + ";");
      out.push("");
    }
  }
});

// Keep sequences aligned for future inserts.
out.push("SELECT setval(pg_get_serial_sequence('workspaces', 'id'), (SELECT MAX(id) FROM workspaces));");
out.push("SELECT setval(pg_get_serial_sequence('test_suites', 'id'), (SELECT MAX(id) FROM test_suites));");
out.push("SELECT setval(pg_get_serial_sequence('test_sessions', 'id'), (SELECT MAX(id) FROM test_sessions));");
out.push("");
out.push("COMMIT;");
out.push("");

const sql = out.join("\n");
const target = resolve(process.cwd(), "seed.sql");
writeFileSync(target, sql, "utf8");
console.log(
  `seed.sql written: ${sessionIdCounter} sessions, ${suiteMeta.length} suites, ${WORKSPACES.length} workspaces | ` +
    `status tally: PASSED=${statusTally.PASSED} SLA_BREACH=${statusTally.SLA_BREACH} FAILED=${statusTally.FAILED} | ` +
    `${(sql.length / 1024 / 1024).toFixed(2)} MB`,
);