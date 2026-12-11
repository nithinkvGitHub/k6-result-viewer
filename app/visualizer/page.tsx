import type { Metadata } from "next";
import { GrafanaK6Viewer } from "@/components/visualizer/GrafanaK6Viewer";

export const metadata: Metadata = {
  title: "Grafana Cloud k6 Result Viewer",
  description: "Grafana Cloud k6-style load test result viewer with live SSE streaming, interactive multi-axis charts, SLA thresholds, and HTTP timing waterfalls.",
};

export default function VisualizerPage() {
  return <GrafanaK6Viewer />;
}
