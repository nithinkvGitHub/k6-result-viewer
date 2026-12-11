import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { SessionReport } from "@/components/session/SessionReport";
import { LoadingBlock } from "@/components/ui";

export const metadata: Metadata = {
  title: "Session Report",
};

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function SessionReportPage({ params }: PageProps) {
  // `params` is request-time data: keep the access inside a Suspense boundary
  // so the static shell prerenders and the report streams in (Cache Components).
  return (
    <Suspense fallback={<LoadingBlock message="Preparing report…" />}>
      <SessionReportContent params={params} />
    </Suspense>
  );
}

async function SessionReportContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sessionId = Number.parseInt(id, 10);
  if (Number.isNaN(sessionId) || sessionId <= 0) {
    notFound();
  }
  return <SessionReport sessionId={sessionId} />;
}