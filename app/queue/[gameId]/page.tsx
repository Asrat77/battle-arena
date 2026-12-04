"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, use } from "react";
import { QueueScreen } from "@/components/queue/QueueScreen";
import { seatsFromParam } from "@/lib/seatChoice";

export default function QueuePage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = use(params);
  return (
    <Suspense>
      <Queue gameId={gameId} />
    </Suspense>
  );
}

function Queue({ gameId }: { gameId: string }) {
  const seats = seatsFromParam(useSearchParams().get("seats"));
  return <QueueScreen gameId={gameId} seats={seats} />;
}
