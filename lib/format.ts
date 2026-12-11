/** Display formatting helpers shared across the portal. */

export function formatInt(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return Math.round(v).toLocaleString("en-US");
}

export function formatNum(v: number | null | undefined, dp = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

export function formatPct(v: number | null | undefined, dp = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return `${formatNum(v, dp)}%`;
}

/** Milliseconds -> "186.1 ms" or "1.24 s" for values >= 1000 ms. */
export function formatMs(v: number | null | undefined, dp = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  if (Math.abs(v) >= 1000) return `${formatNum(v / 1000, 2)} s`;
  return `${formatNum(v, dp)} ms`;
}

/** Elapsed seconds -> "mm:ss" (or "h:mm:ss" beyond an hour) for chart axes. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Duration seconds -> "20m 00s" / "1h 30m". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m ${String(sec).padStart(2, "0")}s`;
}

/** MB -> human-readable "12.2 GB" / "340 MB". */
export function formatMB(mb: number | null | undefined): string {
  if (mb === null || mb === undefined || Number.isNaN(mb)) return "—";
  if (mb >= 1024) return `${formatNum(mb / 1024, 2)} GB`;
  return `${formatNum(mb, mb < 10 ? 2 : 0)} MB`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });
}

/** Signed delta, e.g. "+42.0 ms" / "-11.2%". */
export function formatSigned(v: number, dp = 1, suffix = ""): string {
  const sign = v > 0 ? "+" : "";
  return `${sign}${formatNum(v, dp)}${suffix}`;
}

export function formatSignedPct(v: number, dp = 1): string {
  const sign = v > 0 ? "+" : "";
  return `${sign}${formatNum(v, dp)}%`;
}