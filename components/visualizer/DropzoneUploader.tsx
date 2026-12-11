"use client";

import { useCallback, useRef, useState } from "react";
import { createDemoRun, parseK6SummaryJson } from "@/lib/visualizer/k6Parser";
import type { TestRun } from "@/lib/visualizer/types";

interface DropzoneUploaderProps {
  onRunLoaded: (run: TestRun) => void;
  compact?: boolean;
}

export function DropzoneUploader({ onRunLoaded, compact = false }: DropzoneUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);
      try {
        const text = await file.text();
        const json = JSON.parse(text);
        if (!json || typeof json !== "object" || !json.metrics) {
          throw new Error("File does not look like a k6 --summary-export JSON (missing 'metrics' object).");
        }
        const run = parseK6SummaryJson(json, file.name);
        onRunLoaded(run);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to parse JSON file.");
      }
    },
    [onRunLoaded],
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) void handleFile(file);
    },
    [handleFile],
  );

  if (compact) {
    return (
      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="btn btn-sm"
        >
          Upload k6 JSON
        </button>
        <button
          type="button"
          onClick={() => onRunLoaded(createDemoRun())}
          className="btn btn-sm btn-primary"
        >
          Load Demo Run
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl py-10">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
        className={`panel flex flex-col items-center justify-center border-2 border-dashed p-10 text-center transition-colors ${
          isDragging ? "border-accent bg-accent/5" : "border-hairline"
        }`}
      >
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-hairline bg-panel2 font-mono text-lg font-semibold text-accent">
          k6
        </div>
        <h2 className="text-lg font-semibold text-ink">
          Drop a k6 Summary JSON file to visualize
        </h2>
        <p className="mt-1.5 max-w-md text-sm text-ink2">
          Supports <code className="rounded bg-panel2 px-1.5 py-0.5 font-mono text-xs text-ink">k6 run --summary-export=summary.json</code>.
          All parsing runs locally in your browser.
        </p>

        <input
          ref={inputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
            e.target.value = "";
          }}
        />

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="btn btn-primary"
          >
            Select JSON File
          </button>
          <button
            type="button"
            onClick={() => onRunLoaded(createDemoRun())}
            className="btn"
          >
            Explore Demo Run (250 VUs)
          </button>
        </div>

        {error && (
          <div className="mt-4 w-full rounded-md border border-critical/40 bg-critical/10 px-3 py-2 text-xs text-criticaltext">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
