"use client";

import { ActionButton } from "@/components/ui/afteryou";
import styles from "../decision-action.module.css";

import { useRef, useState } from "react";
import { routes } from "@/lib/contracts";
import type { DraftApproval, DraftContent, SavedRequestDraft } from "@/lib/requests/draft-contract";
import { handoffKey, isHandoffReceipt } from "@/lib/requests/handoff";


export function RequestHandoff({ approval, draft, text, dirty, valid, blocked, enabled, simulated }: {
  approval: DraftApproval;
  draft: SavedRequestDraft | null;
  text: DraftContent;
  dirty: boolean;
  valid: boolean;
  blocked: boolean;
  enabled: boolean;
  simulated: boolean;
}) {
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const recording = useRef(false);
  const ready = enabled && draft !== null && valid && !dirty && !blocked;
  const isPersonalNote = approval.action === "LOCAL_CLEANUP" || approval.action === "REVOKE_PERMISSION";

  async function copy() {
    try {
      await navigator.clipboard.writeText("Subject: " + text.subject + "\n\n" + text.body);
      setNote("Draft copied. Request remains unsent.");
    } catch {
      setNote("Clipboard access is unavailable. Select and copy the subject and body manually.");
    }
  }

  async function confirm() {
    if (!ready || !reviewed || !draft || recorded || recording.current) return;
    recording.current = true;
    setBusy(true);
    setError("");
    setNote("");
    try {
      const key = handoffKey(approval.requestId, draft.version);
      const response = await fetch("/api/requests/" + encodeURIComponent(approval.requestId) + "/execute", {
        method: "POST", cache: "no-store",
        headers: { "Content-Type": "application/json", "If-Match": '"' + draft.version + '"' },
        body: JSON.stringify(routes.execute.request.parse({ channel: "USER_HANDOFF", idempotencyKey: key })),
      });
      if (!response.ok) {
        setError(response.status === 403 ? "The current service protections block this action."
          : response.status === 409 ? "This draft or its handoff record changed. Review the saved draft again."
          : "Handoff recording could not be confirmed. Retry this confirmation to check the result.");
        return;
      }
      const { data, meta } = routes.execute.response.parse(await response.json());
      if (meta.simulated !== simulated || !isHandoffReceipt(data, approval.requestId, key, simulated) ||
          data.serviceId !== approval.serviceId || data.action !== approval.action || data.preparedAt !== approval.preparedAt) {
        throw new Error("Unexpected handoff receipt");
      }
      setRecorded(true);
      setNote(simulated ? "Synthetic handoff recorded. Request remains unsent." : "Manual handoff preparation recorded. Request remains unsent.");
    } catch {
      setError("Handoff recording could not be confirmed. Retry this confirmation to check the result.");
    } finally {
      recording.current = false;
      setBusy(false);
    }
  }

  return <section className={styles.card + " space-y-4"} aria-labelledby="manual-handoff">
    <h2 className={styles.sectionTitle} id="manual-handoff">Manual handoff</h2>
    <p>{isPersonalNote
      ? "Keep this as a personal review note. Find the service’s official settings yourself and review any change before acting."
      : "Copy the draft, then independently find the company’s official privacy page or contact channel. Verify the destination before sharing any information."}</p>
    {dirty && <p className={styles.warning}>You have unsaved edits. Copying includes those edits. Save and review them before recording a handoff.</p>}
    {!draft && !dirty && <p className="text-sm">Save a draft before recording a handoff.</p>}
    {!enabled && <p className={styles.notice}>Handoff recording is unavailable. You can still copy the draft.</p>}
    <ActionButton type="button" variant="secondary" onClick={copy} disabled={!valid}>Copy draft</ActionButton>
    {enabled && !recorded && <>
      <label className={styles.checkRow}>
        <input type="checkbox" className="mt-1" checked={reviewed} disabled={!ready || busy}
          onChange={event => setReviewed(event.target.checked)} />
        <span>I reviewed the saved draft and it matches the approved service and action.</span>
      </label>
      <ActionButton type="button" variant="secondary" disabled={!ready || !reviewed || busy} onClick={confirm}>
        {busy ? "Recording…" : "Confirm manual handoff"}
      </ActionButton>
    </>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {note && <p className={styles.notice} role="status">{note}</p>}
  </section>;
}
