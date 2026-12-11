"use client";

import type { ReactNode } from "react";
import { CartesianGrid, Tooltip, XAxis, YAxis, type TooltipContentProps, type TooltipContentType } from "recharts";
import { getPalette, type ThemeMode } from "@/lib/palette";
import { useTheme } from "@/components/theme";
import { formatClock } from "@/lib/format";

/** Palette for the active theme (light/dark are both selected, never auto-flipped). */
export function useChartPalette() {
  const { mode } = useTheme();
  return getPalette(mode as ThemeMode);
}

/**
 * Time axis for session charts. Category axis over elapsed_seconds so that
 * Recharts brush indices (array positions) stay aligned across synchronized
 * charts, and so stacked charts share identical plot geometry.
 */
export function TimeAxis({
  palette,
  hideLabels = false,
  height = 28,
}: {
  palette: ReturnType<typeof useChartPalette>;
  hideLabels?: boolean;
  height?: number;
}) {
  return (
    <XAxis
      dataKey="elapsed_seconds"
      type="category"
      interval="preserveStartEnd"
      minTickGap={56}
      height={height}
      tick={{ fontSize: 11, fill: hideLabels ? "transparent" : palette.tick }}
      tickFormatter={(v: number) => formatClock(Number(v))}
      axisLine={{ stroke: palette.axis }}
      tickLine={false}
      allowDataOverflow
    />
  );
}

export function ValueAxis({
  palette,
  unit,
  width = 58,
  domain,
}: {
  palette: ReturnType<typeof useChartPalette>;
  unit?: (v: number) => string;
  width?: number;
  domain?: [number | string, number | string];
}) {
  return (
    <YAxis
      width={width}
      domain={domain ?? [0, "auto"]}
      tick={{ fontSize: 11, fill: palette.tick }}
      tickFormatter={unit ? (v: number) => unit(v) : undefined}
      axisLine={false}
      tickLine={false}
      allowDataOverflow
    />
  );
}

export function ChartGrid({ palette }: { palette: ReturnType<typeof useChartPalette> }) {
  // Solid hairlines only — dashed gridlines read as "projection/threshold".
  return <CartesianGrid stroke={palette.grid} strokeWidth={1} vertical={false} />;
}

// ---------------------------------------------------------------------------
// Tooltip — value leads (strong), label follows (secondary); series keyed by
// a short stroke of the series color (line keys, not boxes). All series at
// the hovered X are listed in one tooltip (the crosshair finds the X).
// ---------------------------------------------------------------------------

export interface TooltipRowFormat {
  /** dataKey -> display formatter */
  [dataKey: string]: ((value: number) => string) | undefined;
}

export function makeTooltipContent(
  titleFormatter: (label: number | string) => string,
  formatters: TooltipRowFormat,
) {
  return function ChartTooltipContent(props: TooltipContentProps): ReactNode {
    const { active, label, payload } = props;
    if (!active || !payload || payload.length === 0) return null;
    return (
      <div className="pointer-events-none rounded-md border border-hairline bg-panel px-2.5 py-2 shadow-lg">
        <div className="mb-1 text-[11px] font-semibold text-ink2">{titleFormatter(label ?? "")}</div>
        <ul className="space-y-0.5">
          {payload.map((entry, i) => {
            const key = typeof entry.dataKey === "string" ? entry.dataKey : String(entry.dataKey ?? "");
            const fmt = formatters[key];
            const raw = entry.value;
            const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
            const display = fmt && Number.isFinite(value) ? fmt(value) : raw === undefined ? "—" : String(raw);
            const color = entry.stroke ?? entry.color ?? "currentColor";
            return (
              <li key={`${key}-${i}`} className="flex items-center gap-2 text-xs">
                <span className="inline-block h-0.5 w-3 rounded-full" style={{ background: color }} aria-hidden="true" />
                <span className="text-ink2">{entry.name ?? key}</span>
                <span className="ml-auto font-semibold tabular-nums text-ink">{display}</span>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };
}

/** Shared <Tooltip> with panel-styled crosshair cursor. */
export function SessionTooltip({
  content,
}: {
  content: TooltipContentType;
}) {
  const palette = useChartPalette();
  return (
    <Tooltip
      content={content}
      cursor={{ stroke: palette.axis, strokeWidth: 1 }}
      isAnimationActive={false}
      wrapperStyle={{ outline: "none", zIndex: 10 }}
    />
  );
}