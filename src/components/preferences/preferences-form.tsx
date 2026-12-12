"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { isMockApiEnabled } from "@/lib/client/config";
import type { Preferences, Service } from "@/lib/contracts";
import { changedPreferences, isPreferencesAuthError, loadPreferences, loadServices, savePreferences, setServiceProtection } from "./api";

type LoadState = { status: "loading" } | { status: "error"; unauthorised: boolean } |
  { status: "ready"; saved: Preferences; draft: Preferences };
type ServicesState = { status: "loading" | "error" } | { status: "ready"; items: Service[] };

const actionClass = "rounded border border-slate-600 px-4 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-4 disabled:opacity-50";

function Option({ id, label, description, checked, onChange }: {
  id: string; label: string; description: ReactNode; checked: boolean; onChange: (checked: boolean) => void;
}) {
  return (
    <div>
      <label className="flex items-start gap-3 font-medium" htmlFor={id}>
        <input id={id} className="mt-1 size-4 accent-slate-800" type="checkbox" checked={checked}
          aria-describedby={id + "-description"} onChange={event => onChange(event.target.checked)} />
        {label}
      </label>
      <p className="mt-1 pl-7 text-sm text-slate-700" id={id + "-description"}>{description}</p>
    </div>
  );
}

export function PreferencesForm() {
  const mock = isMockApiEnabled();
  const [load, setLoad] = useState<LoadState>({ status: "loading" });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [services, setServices] = useState<ServicesState>({ status: "loading" });
  const [serviceAttempt, setServiceAttempt] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "success" | "error" | "unauthorised">("idle");
  const submitting = useRef(false);
  const ready = load.status === "ready";

  useEffect(() => {
    let active = true;
    loadPreferences().then(saved => {
      if (active) setLoad({ status: "ready", saved, draft: saved });
    }).catch(error => {
      if (active) setLoad({ status: "error", unauthorised: isPreferencesAuthError(error) });
    });
    return () => { active = false; };
  }, [loadAttempt]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    loadServices(() => !active).then(items => {
      if (active) setServices({ status: "ready", items });
    }).catch(() => {
      if (active) setServices({ status: "error" });
    });
    return () => { active = false; };
  }, [ready, serviceAttempt]);

  const dirty = ready && Object.keys(changedPreferences(load.saved, load.draft)).length > 0;
  const saving = saveState === "saving";

  function edit(update: (draft: Preferences) => Preferences) {
    if (submitting.current) return;
    setSaveState("idle");
    setLoad(current => current.status === "ready" ? { ...current, draft: update(current.draft) } : current);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || load.status !== "ready" || !dirty) return;
    submitting.current = true;
    setSaveState("saving");
    try {
      const saved = await savePreferences(load.saved, load.draft);
      if (!saved) {
        setSaveState("idle");
        return;
      }
      setLoad({ status: "ready", saved, draft: saved });
      setSaveState("success");
    } catch (error) {
      setSaveState(isPreferencesAuthError(error) ? "unauthorised" : "error");
    } finally {
      submitting.current = false;
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 text-slate-900 sm:px-8">
      {mock && <p className="mb-2 text-sm font-medium text-slate-700">Synthetic demo data</p>}
      <h1 className="text-3xl font-semibold">Privacy preferences</h1>
      <p className="mt-2 text-slate-700">Choose your AI processing, notification, and service protection settings.</p>

      {load.status === "loading" && <p className="mt-6" role="status">Loading privacy preferences…</p>}
      {load.status === "error" && (
        <section className="mt-6 space-y-3">
          <p role="alert">{load.unauthorised ? "Sign in to manage privacy preferences." : "Privacy preferences are unavailable right now."}</p>
          {mock && load.unauthorised && <p>Open the <Link className="underline" href="/mock-smoke">synthetic sign-in page</Link>, then return here.</p>}
          {!mock && load.unauthorised && <Link className="underline" href="/login?next=%2Fpreferences">Sign in</Link>}
          <button className={actionClass} type="button" onClick={() => {
            setLoad({ status: "loading" });
            setLoadAttempt(attempt => attempt + 1);
          }}>Retry loading preferences</button>
        </section>
      )}

      {load.status === "ready" && (
        <form className="mt-7 space-y-5" onSubmit={submit} aria-busy={saving}>
          <fieldset className="space-y-5" disabled={saving}>
            <legend className="sr-only">Editable privacy preferences</legend>
            <Option id="external-ai" label="Allow external AI processing" checked={load.draft.allowExternalAi}
              description="Allows eligible analysis to use the configured external AI provider. Privacy actions still require your explicit approval."
              onChange={allowExternalAi => edit(draft => ({ ...draft, allowExternalAi }))} />
            <Option id="redaction" label="Redact personal information before AI processing" checked={load.draft.redactBeforeAi}
              description={<>This setting records your preference for removing personal information from AI inputs. <strong>Turning it off may expose personal information to the external provider during eligible analysis.</strong></>}
              onChange={redactBeforeAi => edit(draft => ({ ...draft, redactBeforeAi }))} />
            <Option id="response-notifications" label="Notify me when a company responds" checked={load.draft.notifyOnResponse}
              description="Records whether you want response notifications. Notification delivery is pending."
              onChange={notifyOnResponse => edit(draft => ({ ...draft, notifyOnResponse }))} />

            <fieldset className="rounded border border-slate-300 px-4 pb-4">
              <legend className="px-1 font-semibold">Protected services</legend>
              <p className="mt-1 text-sm text-slate-700">Select services that need extra caution when the Decision Agent recommends actions that could disrupt access.</p>
              {services.status === "loading" && <p className="mt-3" role="status">Loading services…</p>}
              {services.status === "error" && <div className="mt-3 space-y-2">
                <p role="alert">Could not load services. You can still edit your other preferences.</p>
                <button className={actionClass} type="button" onClick={() => {
                  setServices({ status: "loading" });
                  setServiceAttempt(attempt => attempt + 1);
                }}>Retry loading services</button>
              </div>}
              {services.status === "ready" && (services.items.length === 0
                ? <p className="mt-3 text-sm">No services available to protect.</p>
                : <ul className="mt-3 divide-y divide-slate-200">
                  {services.items.map(service => {
                    const checked = load.draft.protectedServiceIds.includes(service.id);
                    return <li key={service.id}>
                      <label className="flex min-w-0 flex-wrap items-center gap-3 py-2">
                        <input className="size-4 accent-slate-800" type="checkbox" checked={checked}
                          onChange={event => {
                            const enabled = event.target.checked;
                            edit(draft => ({ ...draft, protectedServiceIds: setServiceProtection(draft.protectedServiceIds, service.id, enabled) }));
                          }} />
                        <span className="break-words">{service.name}</span>
                        {checked && <span className="rounded bg-slate-100 px-2 py-1 text-xs font-medium">Protected</span>}
                      </label>
                    </li>;
                  })}
                </ul>)}
            </fieldset>
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <button className={actionClass + " bg-slate-900 text-white"} disabled={saving || !dirty}>
              {saving ? "Saving…" : saveState === "error" || saveState === "unauthorised" ? "Retry save" : "Save preferences"}
            </button>
            <p role="status">{saving ? "Saving preferences…" : saveState === "success" ? "Privacy preferences saved." : dirty ? "Unsaved changes" : ""}</p>
          </div>
          {(saveState === "error" || saveState === "unauthorised") && (
            <p role="alert" className="text-red-800">
              {saveState === "unauthorised" ? "Sign in again to save. Your edits are still here." : "Could not confirm the save. Your edits are still here. Retry to save them."}
            </p>
          )}
        </form>
      )}
    </main>
  );
}
