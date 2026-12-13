import Link from "next/link";
import { redirect } from "next/navigation";
import { isMockApiEnabled } from "@/lib/client/config";
import { getVerifiedUser } from "@/lib/server/auth";
import { aggregateAvailableDashboard } from "@/lib/server/dashboard/aggregate";
import { readOwnedRequestCounts } from "@/lib/server/requests/tracker";
import { createSupabaseServerClient } from "@/lib/server/supabase/server";
import { MockDashboard } from "@/components/dashboard/mock-dashboard";
import { RelationshipChart } from "@/components/dashboard/relationship-chart";
import { listRecentDashboardActivity } from "@/lib/server/dashboard/activity";
import { LogoutButton } from "@/components/logout-button";

export default async function AppHome() {
  if (isMockApiEnabled()) return <MockDashboard />;
  const user = await getVerifiedUser();
  if (!user) redirect("/login?next=%2Fapp");
  const client = await createSupabaseServerClient();
  let summary: Awaited<ReturnType<typeof aggregateAvailableDashboard>>;
  try { summary = await aggregateAvailableDashboard(client, user.id); }
  catch { return <main className="mx-auto max-w-5xl p-6"><h1 className="text-2xl font-semibold">Privacy dashboard</h1><p role="alert">Dashboard data is unavailable. Reload to try again.</p></main>; }
  const [activity, requestCounts] = await Promise.all([
    listRecentDashboardActivity(client, user.id).catch(() => null),
    readOwnedRequestCounts(client, user.id).catch(() => null),
  ]);
  const cards = [
    { label: "Discovered services", value: summary.services, href: "/app/footprint" },
    { label: "Evidence records", value: summary.evidence, href: "/app/discovery/import" },
    { label: "Services with policy analyses", value: summary.analysed, href: "/app/footprint" },
    { label: "Recommendations awaiting review", value: summary.recommendationsPending, href: "/recommendations" },
  ];
  return <main className="mx-auto max-w-5xl space-y-8 p-4 sm:p-6">
    <header className="ay-masthead flex flex-wrap items-center justify-between gap-3"><div><p className="ay-eyebrow">Your workspace</p><h1>Privacy dashboard</h1><p>Review what your evidence currently supports.</p></div><LogoutButton /></header>
    <section aria-label="Summary" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{cards.map(card =>
      <Link key={card.label} href={card.href} className="rounded-[20px] border border-ay-border bg-white p-5 no-underline shadow-ay-card focus-visible:outline-2"><h2 className="text-sm text-ay-muted">{card.label}</h2><p className="mt-5 text-3xl font-semibold text-ay-ink">{card.value}</p></Link>)}</section>
    <section><h2 className="text-xl font-semibold">Service relationships</h2><p>Based on discovered services; unknown relationships remain unconfirmed.</p>
      <RelationshipChart rows={summary.relationships} />
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">{summary.relationships.map(row => <li key={row.label} className="rounded border p-3">{row.label}: {row.count}</li>)}</ul>
      <Link className="underline" href="/app/footprint">Explore digital footprint</Link></section>
    <section><h2 className="text-xl font-semibold">Policy coverage</h2><p>{summary.analysed} of {summary.services} services have an available policy analysis. A policy statement does not prove a service holds your data.</p></section>
    <section className="space-y-2"><h2 className="text-xl font-semibold">Privacy requests and monitoring</h2>
      {requestCounts ? <dl className="grid gap-2 sm:grid-cols-2">
        <div className="rounded border p-3"><dt>Open requests</dt><dd>{requestCounts.requestsOpen}</dd></div>
        <div className="rounded border p-3"><dt>Company claims of completion (unverified)</dt><dd>{requestCounts.requestsCompanyConfirmed}</dd></div>
      </dl> : <p>Request counts are unavailable.</p>}
      <Link className="underline" href="/requests">Open request tracker</Link></section>
    <section><h2 className="text-xl font-semibold">Recent activity</h2>{activity === null ? <p>Activity is unavailable.</p> : activity.length === 0 ? <p>No recorded activity yet.</p> : <ol className="space-y-2">{activity.map(item => <li key={`${item.id}-${item.label}`} className="rounded border p-3"><span className="capitalize">{item.label}</span> · <time dateTime={item.at}>{new Date(item.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</time></li>)}</ol>}</section>
    <section><h2 className="text-xl font-semibold">Next action</h2><p>{summary.evidence === 0 ? "Start by importing evidence." : summary.services === 0 ? "Review your evidence and run Discovery when available." : summary.recommendationsPending > 0 ? "Review your pending recommendations." : "Explore your digital footprint and policy coverage."}</p>
      <Link className="underline" href={summary.evidence === 0 ? "/app/discovery/import" : summary.recommendationsPending > 0 ? "/recommendations" : "/app/footprint"}>Continue</Link></section>
  </main>;
}
