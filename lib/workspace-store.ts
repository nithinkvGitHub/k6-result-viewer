/**
 * Last-selected workspace memory.
 *
 * Industry APM portals (Grafana, Datadog, WebLOAD) remember the workspace a
 * user was last working in and restore it on the next visit. The selection is
 * persisted to localStorage under WORKSPACE_STORAGE_KEY and restored by the
 * explorer/GlobalBar on mount (URL params still win when present, so deep
 * links remain authoritative).
 */
export const WORKSPACE_STORAGE_KEY = "k6portal-workspace";

export function readLastWorkspaceId(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function writeLastWorkspaceId(id: number | null): void {
  if (typeof window === "undefined") return;
  try {
    if (id === null) window.localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    else window.localStorage.setItem(WORKSPACE_STORAGE_KEY, String(id));
  } catch {
    // Storage unavailable (private mode etc.) — memory is best-effort.
  }
}