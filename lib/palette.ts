/**
 * Chart palette — validated reference dataviz palette (see dataviz skill).
 *
 * Categorical slots are assigned in fixed order (never cycled) and color
 * follows the entity: slot 1 blue = load/throughput volume, slots 2-5 =
 * response-time percentiles, session identity in comparison reports keeps
 * its slot across every chart. Status colors are reserved for meaning
 * (2xx/4xx/5xx classes, deltas) and always ship with a label.
 *
 * Light-mode slots 2-5 sit below 3:1 contrast on white; the mitigation is
 * the mandatory table-view twin on every chart panel (ChartPanel toggle).
 */

export type ThemeMode = "light" | "dark";

export interface ChartPalette {
  /** Categorical slots 1-5, fixed order. */
  series: [string, string, string, string, string];
  /** Status roles (fixed, never themed). */
  good: string;
  warning: string;
  serious: string;
  critical: string;
  /** Chrome & ink. */
  surface: string;
  grid: string;
  axis: string;
  tick: string;
  /** Delta text colors (good = improvement, critical = degradation). */
  deltaGood: string;
  deltaCritical: string;
}

const LIGHT: ChartPalette = {
  series: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"],
  good: "#0aac23",
  warning: "#fbb315",
  serious: "#f18a59",
  critical: "#dc3c3d",
  surface: "#ffffff",
  grid: "#e7e7e7",
  axis: "#c2c2c2",
  tick: "#666666",
  deltaGood: "#006c10",
  deltaCritical: "#b02526",
};

const DARK: ChartPalette = {
  series: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b"],
  good: "#0aac23",
  warning: "#fbb315",
  serious: "#f18a59",
  critical: "#dc3c3d",
  surface: "#191919",
  grid: "#303030",
  axis: "#474747",
  tick: "#9c9c9c",
  deltaGood: "#53c556",
  deltaCritical: "#ef7373",
};

export function getPalette(mode: ThemeMode): ChartPalette {
  return mode === "dark" ? DARK : LIGHT;
}