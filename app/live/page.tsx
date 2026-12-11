"use client";

import { GlobalBar } from "@/components/explorer/GlobalBar";
import { LiveRunMonitor } from "@/components/live/LiveRunMonitor";

export default function LivePage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <GlobalBar
        workspaceId={null}
        suiteId={null}
        onWorkspaceChange={() => {}}
        onSuiteChange={() => {}}
      />
      <LiveRunMonitor />
    </div>
  );
}
