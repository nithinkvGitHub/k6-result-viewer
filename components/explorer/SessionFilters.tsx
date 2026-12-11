"use client";

export type DatePreset = "7d" | "30d" | "all" | "custom";

export interface FilterState {
  preset: DatePreset;
  from: string; // yyyy-mm-dd (date input value)
  to: string;
  status: string; // "" | PASSED | SLA_BREACH | FAILED
  buildTag: string;
}

export const DEFAULT_FILTERS: FilterState = {
  preset: "30d",
  from: "",
  to: "",
  status: "",
  buildTag: "",
};

const PRESETS: { id: DatePreset; label: string }[] = [
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
  { id: "all", label: "All time" },
];

function isoDateDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/**
 * One filter row above everything it scopes (date range first, presets before
 * the custom range). All results below re-render against the same slice.
 */
export function SessionFilters({
  filters,
  onChange,
}: {
  filters: FilterState;
  onChange: (next: FilterState) => void;
}) {
  const set = (patch: Partial<FilterState>) => onChange({ ...filters, ...patch });

  const applyPreset = (preset: DatePreset) => {
    if (preset === "custom") {
      set({ preset, from: filters.from || isoDateDaysAgo(30), to: filters.to || new Date().toISOString().slice(0, 10) });
    } else {
      set({ preset, from: "", to: "" });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Session filters">
      <div className="segmented" role="group" aria-label="Date range presets">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" onClick={() => applyPreset(p.id)} aria-pressed={filters.preset === p.id}>
            {p.label}
          </button>
        ))}
        <button type="button" onClick={() => applyPreset("custom")} aria-pressed={filters.preset === "custom"}>
          Custom
        </button>
      </div>

      {filters.preset === "custom" ? (
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            className="input"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(e) => set({ from: e.target.value })}
            aria-label="From date"
          />
          <span className="text-xs text-ink3">→</span>
          <input
            type="date"
            className="input"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(e) => set({ to: e.target.value })}
            aria-label="To date"
          />
        </div>
      ) : null}

      <select
        className="input"
        value={filters.status}
        onChange={(e) => set({ status: e.target.value })}
        aria-label="Status filter"
      >
        <option value="">All statuses</option>
        <option value="PASSED">PASSED</option>
        <option value="SLA_BREACH">SLA BREACH</option>
        <option value="FAILED">FAILED</option>
      </select>

      <input
        type="search"
        className="input w-40"
        placeholder="Build / release tag…"
        value={filters.buildTag}
        onChange={(e) => set({ buildTag: e.target.value })}
        aria-label="Build tag filter"
      />

      <button
        type="button"
        className="btn btn-sm"
        onClick={() => onChange(DEFAULT_FILTERS)}
        title="Reset all filters"
      >
        Reset
      </button>
    </div>
  );
}