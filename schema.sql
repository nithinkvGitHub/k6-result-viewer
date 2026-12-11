-- ============================================================================
-- k6 Performance Testing Results & Analytics Portal — PostgreSQL schema
--
-- Standalone DDL. Works with Docker Compose or any local PostgreSQL 14+:
--   psql "$DATABASE_URL" -f schema.sql
-- Idempotent: drops and recreates all portal tables.
-- ============================================================================

DROP TABLE IF EXISTS session_errors CASCADE;
DROP TABLE IF EXISTS session_checks CASCADE;
DROP TABLE IF EXISTS session_slas CASCADE;
DROP TABLE IF EXISTS session_transactions CASCADE;
DROP TABLE IF EXISTS session_timeseries CASCADE;
DROP TABLE IF EXISTS test_sessions CASCADE;
DROP TABLE IF EXISTS test_suites CASCADE;
DROP TABLE IF EXISTS workspaces CASCADE;

-- ----------------------------------------------------------------------------
-- workspaces: top-level tenant/project grouping (e.g. "Core Banking API")
-- ----------------------------------------------------------------------------
CREATE TABLE workspaces (
    id          SERIAL PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    slug        TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- test_suites: k6 test scripts inside a workspace (e.g. "01_Checkout_Peak_Load")
-- ----------------------------------------------------------------------------
CREATE TABLE test_suites (
    id             SERIAL PRIMARY KEY,
    workspace_id   INTEGER NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    name           TEXT NOT NULL,
    script_path    TEXT NOT NULL DEFAULT '',
    script_version TEXT NOT NULL DEFAULT '',
    description    TEXT NOT NULL DEFAULT '',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (workspace_id, name)
);

CREATE INDEX idx_suites_workspace ON test_suites (workspace_id);

-- ----------------------------------------------------------------------------
-- test_sessions: one historic k6 execution. Summary metrics are denormalized
-- here so the History Grid renders without touching child tables.
--   status       execution outcome: PASSED | SLA_BREACH | FAILED
--   sla_verdict  human-readable verdict shown in the grid
-- ----------------------------------------------------------------------------
CREATE TABLE test_sessions (
    id                    SERIAL PRIMARY KEY,
    suite_id              INTEGER NOT NULL REFERENCES test_suites (id) ON DELETE CASCADE,
    build_tag             TEXT NOT NULL,
    status                TEXT NOT NULL CHECK (status IN ('PASSED', 'SLA_BREACH', 'FAILED')),
    sla_verdict           TEXT NOT NULL DEFAULT '',
    environment           TEXT NOT NULL DEFAULT '',
    target_host           TEXT NOT NULL DEFAULT '',
    script_version        TEXT NOT NULL DEFAULT '',
    load_generators       INTEGER NOT NULL DEFAULT 1,
    started_at            TIMESTAMPTZ NOT NULL,
    duration_seconds      INTEGER NOT NULL,
    peak_vus              INTEGER NOT NULL,
    total_requests        BIGINT NOT NULL,
    throughput_rps        NUMERIC(10, 2) NOT NULL,
    avg_response_time_ms  NUMERIC(10, 2) NOT NULL,
    p90_response_time_ms  NUMERIC(10, 2) NOT NULL,
    p95_response_time_ms  NUMERIC(10, 2) NOT NULL,
    p99_response_time_ms  NUMERIC(10, 2) NOT NULL,
    error_rate_pct        NUMERIC(6, 3) NOT NULL,
    received_mb           NUMERIC(12, 2) NOT NULL,
    sent_mb               NUMERIC(12, 2) NOT NULL,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_sessions_suite_started ON test_sessions (suite_id, started_at DESC);
CREATE INDEX idx_sessions_started ON test_sessions (started_at DESC);
CREATE INDEX idx_sessions_status ON test_sessions (status);

-- ----------------------------------------------------------------------------
-- session_timeseries: per-bucket load/latency/throughput samples.
-- elapsed_seconds is seconds since session start (T+0s, T+10s, ...), which
-- lets runs from different days be overlaid in comparison reports.
-- ----------------------------------------------------------------------------
CREATE TABLE session_timeseries (
    id              BIGSERIAL PRIMARY KEY,
    session_id      INTEGER NOT NULL REFERENCES test_sessions (id) ON DELETE CASCADE,
    elapsed_seconds INTEGER NOT NULL,
    bucket_seconds  INTEGER NOT NULL DEFAULT 10,
    vus             NUMERIC(8, 2) NOT NULL,
    http_reqs_rate  NUMERIC(10, 2) NOT NULL,
    failed_rate     NUMERIC(10, 2) NOT NULL,
    avg_rt_ms       NUMERIC(10, 2) NOT NULL,
    p90_rt_ms       NUMERIC(10, 2) NOT NULL,
    p95_rt_ms       NUMERIC(10, 2) NOT NULL,
    p99_rt_ms       NUMERIC(10, 2) NOT NULL,
    status_2xx      INTEGER NOT NULL,
    status_4xx      INTEGER NOT NULL,
    status_5xx      INTEGER NOT NULL,
    received_mbps   NUMERIC(10, 3) NOT NULL,
    sent_mbps       NUMERIC(10, 3) NOT NULL,
    UNIQUE (session_id, elapsed_seconds)
);

CREATE INDEX idx_timeseries_session ON session_timeseries (session_id, elapsed_seconds);

-- ----------------------------------------------------------------------------
-- session_transactions: per k6 group() / HTTP endpoint statistics for a session.
-- trend: JSONB array of { t, avg, p95 } samples used by the inline mini-chart
--        when a row is expanded (t = elapsed seconds).
-- ----------------------------------------------------------------------------
CREATE TABLE session_transactions (
    id          BIGSERIAL PRIMARY KEY,
    session_id  INTEGER NOT NULL REFERENCES test_sessions (id) ON DELETE CASCADE,
    kind        TEXT NOT NULL CHECK (kind IN ('GROUP', 'ENDPOINT')),
    name        TEXT NOT NULL,
    method      TEXT,
    url         TEXT,
    pass_count  INTEGER NOT NULL,
    fail_count  INTEGER NOT NULL,
    min_ms      NUMERIC(10, 2) NOT NULL,
    avg_ms      NUMERIC(10, 2) NOT NULL,
    median_ms   NUMERIC(10, 2) NOT NULL,
    p90_ms      NUMERIC(10, 2) NOT NULL,
    p95_ms      NUMERIC(10, 2) NOT NULL,
    p99_ms      NUMERIC(10, 2) NOT NULL,
    max_ms      NUMERIC(10, 2) NOT NULL,
    stddev_ms   NUMERIC(10, 2) NOT NULL,
    error_pct   NUMERIC(6, 3) NOT NULL,
    trend       JSONB NOT NULL DEFAULT '[]'
);

CREATE INDEX idx_transactions_session ON session_transactions (session_id);

-- ----------------------------------------------------------------------------
-- session_slas: configured SLA thresholds vs. measured values for a session.
-- margin_pct: headroom toward the target, positive = passing margin.
--   operator '<'  -> (target - actual) / target * 100
--   operator '>=' -> (actual - target) / target * 100
-- ----------------------------------------------------------------------------
CREATE TABLE session_slas (
    id           BIGSERIAL PRIMARY KEY,
    session_id   INTEGER NOT NULL REFERENCES test_sessions (id) ON DELETE CASCADE,
    metric       TEXT NOT NULL,
    operator     TEXT NOT NULL,
    target_value NUMERIC(12, 3) NOT NULL,
    target_unit  TEXT NOT NULL DEFAULT '',
    actual_value NUMERIC(12, 3) NOT NULL,
    margin_pct   NUMERIC(8, 2) NOT NULL,
    verdict      TEXT NOT NULL CHECK (verdict IN ('PASS', 'BREACH'))
);

CREATE INDEX idx_slas_session ON session_slas (session_id);

-- ----------------------------------------------------------------------------
-- session_checks: k6 functional checks (e.g. "status is 200") per session.
-- ----------------------------------------------------------------------------
CREATE TABLE session_checks (
    id            BIGSERIAL PRIMARY KEY,
    session_id    INTEGER NOT NULL REFERENCES test_sessions (id) ON DELETE CASCADE,
    check_name    TEXT NOT NULL,
    pass_count    INTEGER NOT NULL,
    fail_count    INTEGER NOT NULL,
    pass_rate_pct NUMERIC(6, 2) NOT NULL
);

CREATE INDEX idx_checks_session ON session_checks (session_id);

-- ----------------------------------------------------------------------------
-- session_errors: aggregated error diagnostics grouped by status/endpoint/message.
-- ----------------------------------------------------------------------------
CREATE TABLE session_errors (
    id               BIGSERIAL PRIMARY KEY,
    session_id       INTEGER NOT NULL REFERENCES test_sessions (id) ON DELETE CASCADE,
    http_status      INTEGER,
    endpoint         TEXT NOT NULL,
    error_message    TEXT NOT NULL,
    first_occurrence TIMESTAMPTZ NOT NULL,
    last_occurrence  TIMESTAMPTZ NOT NULL,
    frequency        INTEGER NOT NULL
);

CREATE INDEX idx_errors_session ON session_errors (session_id);