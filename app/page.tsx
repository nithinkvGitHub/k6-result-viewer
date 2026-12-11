import { Suspense } from "react";
import type { Metadata } from "next";
import { SessionExplorer } from "@/components/explorer/SessionExplorer";
import { LoadingBlock } from "@/components/ui";

export const metadata: Metadata = {
  title: "Session Explorer",
};

export default function HomePage() {
  return (
    <Suspense fallback={<LoadingBlock message="Loading workspace…" />}>
      <SessionExplorer />
    </Suspense>
  );
}