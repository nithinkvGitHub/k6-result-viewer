import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { SessionDashboard } from "@/components/session/SessionDashboard";
import { LoadingBlock } from "@/components/ui";

export const metadata: Metadata = {
  title: "Session Analytics",
};

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function SessionPage({ params }: PageProps) {
  // `params` is request-time data: keep the access inside a Suspense boundary
  // so the static shell prerenders and the dashboard streams in (Cache Components).
  return (
    <Suspense fallback={<LoadingBlock message="Loading session…" />}>
      <SessionPageContent params={params} />
    </Suspense>
  );
}

async function SessionPageContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sessionId = Number.parseInt(id, 10);
  if (Number.isNaN(sessionId) || sessionId <= 0) {
    notFound();
  }
  return <SessionDashboard sessionId={sessionId} />;
}