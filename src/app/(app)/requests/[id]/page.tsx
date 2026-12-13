import { notFound, redirect } from "next/navigation";
import { RequestDraftEditor } from "@/components/requests/draft-editor";
import { isMockApiEnabled } from "@/lib/client/config";
import { Id } from "@/lib/contracts";
import { getVerifiedUser } from "@/lib/server/auth";
import { areRequestDraftWritesEnabled } from "@/lib/server/requests/draft";
import { areRequestHandoffsEnabled } from "@/lib/server/requests/handoff";
import { areMonitoringWritesEnabled } from "@/lib/server/requests/monitoring";

export default async function RequestDraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!Id.safeParse(id).success) notFound();
  const mock = process.env.NODE_ENV !== "production" && isMockApiEnabled();
  if (!mock && !await getVerifiedUser()) redirect(`/login?next=${encodeURIComponent(`/requests/${id}`)}`);
  return <RequestDraftEditor key={id} requestId={id} canSave={mock || areRequestDraftWritesEnabled()}
    canHandoff={mock || areRequestHandoffsEnabled()} canMonitor={mock || areMonitoringWritesEnabled()} simulated={mock} />;
}
