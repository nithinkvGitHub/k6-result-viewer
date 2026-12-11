/** CSV export helpers (client-side; no server round-trip needed). */

function escapeCsvValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Build CSV text from an array of flat row objects.
 * Columns default to the union of keys across rows (first-seen order).
 */
export function toCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  if (rows.length === 0 && !columns) return "";
  const cols =
    columns ??
    [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const lines = [cols.map(escapeCsvValue).join(",")];
  for (const row of rows) {
    lines.push(cols.map((col) => escapeCsvValue(row[col])).join(","));
  }
  return lines.join("\r\n");
}

/** Trigger a browser download of CSV text. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}