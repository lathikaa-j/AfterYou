"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { loadServices } from "@/components/preferences/api";
import { RequestStatus, routes, type PrivacyRequest } from "@/lib/contracts";
import { draftActionLabels } from "@/lib/requests/draft-template";
import { requestStatusLabels } from "@/lib/requests/tracker";

const control = "rounded-md border border-slate-500 px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50";

async function fetchPage(status: PrivacyRequest["status"] | null, simulated: boolean, cursor?: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ limit: "20" });
  if (status) query.set("status", status);
  if (cursor) query.set("cursor", cursor);
  const response = await fetch(routes.requests.path + "?" + query, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Request history unavailable");
  const { data, meta } = routes.requests.response.parse(await response.json());
  if (meta.simulated !== simulated || (data.page.hasMore && (!data.page.cursor || data.page.cursor === cursor))) {
    throw new Error("Invalid request history page");
  }
  return data;
}

function RequestResults({ status, simulated, names }: {
  status: PrivacyRequest["status"] | null; simulated: boolean; names: Map<string, string>;
}) {
  const [items, setItems] = useState<PrivacyRequest[]>();
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const moreRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchPage(status, simulated, undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setItems(result.items);
      setCursor(result.page.cursor);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => { controller.abort(); moreRequest.current?.abort(); };
  }, [status, simulated, revision]);

  async function more() {
    if (!cursor || moreRequest.current) return;
    const controller = new AbortController();
    moreRequest.current = controller;
    setBusy(true);
    setError(false);
    try {
      const result = await fetchPage(status, simulated, cursor, controller.signal);
      if (controller.signal.aborted) return;
      setItems(current => [...new Map([...(current ?? []), ...result.items].map(item => [item.id, item])).values()]);
      setCursor(result.page.cursor);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      moreRequest.current = null;
    }
  }

  return <section aria-label="Request results" className="space-y-3">
    {error && <div className="space-y-2">
      <p role="alert">{items ? "The next page could not be loaded." : "Request history could not be loaded."}</p>
      {!items && <button className={control} type="button" onClick={() => { setError(false); setRevision(value => value + 1); }}>Retry</button>}
    </div>}
    {!error && items === undefined && <p role="status">Loading requests…</p>}
    {items?.length === 0 && <p>{status ? "No requests match this status." : "No requests yet."}</p>}
    {items?.map(item => {
      const last = item.timeline.at(-1);
      const action = item.action === "NONE" ? "No action" : draftActionLabels[item.action];
      return <article key={item.id} className="space-y-2 rounded-lg border border-slate-300 p-4">
        <h2 className="break-words text-lg font-semibold">{names.get(item.serviceId) ?? "Service " + item.serviceId}</h2>
        <p>{action}</p>
        <p className="font-medium">{requestStatusLabels[item.status]}</p>
        {item.submittedAt && <p className="text-sm">Submission USER-REPORTED / UNVERIFIED</p>}
        {last && <p className="text-sm">{last.detail} <time dateTime={last.at}>{last.at}</time></p>}
        <Link className="underline" href={"/requests/" + item.id}>View request and activity</Link>
      </article>;
    })}
    {cursor && <button type="button" className={control} onClick={more} disabled={busy}>{busy ? "Loading…" : "Load more requests"}</button>}
  </section>;
}

export function RequestTracker({ simulated }: { simulated: boolean }) {
  const [status, setStatus] = useState<PrivacyRequest["status"] | null>(null);
  const [names, setNames] = useState(new Map<string, string>());

  useEffect(() => {
    let active = true;
    void loadServices(() => !active).then(services => {
      if (active) setNames(new Map(services.map(service => [service.id, service.name])));
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  return <main className="mx-auto max-w-3xl space-y-5 px-4 py-8 text-slate-900 sm:px-8">
    <Link href="/recommendations" className="text-sm underline">Privacy recommendations</Link>
    <header className="space-y-2">
      {simulated && <p className="text-sm font-medium">Synthetic demo</p>}
      <h1 className="text-3xl font-semibold">Privacy request tracker</h1>
      <p>Review approved actions, reported submissions, and recorded company responses.</p>
    </header>
    <label className="flex flex-wrap items-center gap-2">
      <span>Status</span>
      <select className={control} value={status ?? ""} onChange={event => {
        const selection = RequestStatus.safeParse(event.target.value);
        setStatus(selection.success ? selection.data : null);
      }}>
        <option value="">All statuses</option>
        {RequestStatus.options.map(value => <option key={value} value={value}>{requestStatusLabels[value]}</option>)}
      </select>
    </label>
    <RequestResults key={status ?? "all"} status={status} simulated={simulated} names={names} />
  </main>;
}
