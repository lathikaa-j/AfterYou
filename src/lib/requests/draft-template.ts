import type { DraftApproval, DraftContent } from "./draft-contract";

export const draftActionLabels: Record<DraftApproval["action"], string> = {
  ACCESS: "Access personal data",
  WITHDRAW_CONSENT: "Withdraw consent",
  REVOKE_PERMISSION: "Review app permissions",
  OPT_OUT: "Opt out",
  ERASURE: "Request erasure",
  DELETE_ACCOUNT: "Request account deletion",
  LOCAL_CLEANUP: "Review local browser data",
};

const confirmation = "I am unsure whether I have an active account or whether you currently hold personal data about me.";
const verify = "If you need to verify my identity, please explain the minimum information needed and a secure way to provide it.";

const companyRequests = {
  ACCESS: ["Personal data access request", "Please confirm whether you process personal data about me. If so, please tell me how to obtain a copy and information about how it is used."],
  WITHDRAW_CONSENT: ["Consent withdrawal request", "Where you rely on my consent to process personal data, I withdraw that consent. Please confirm the scope of the withdrawal and any steps I need to take."],
  OPT_OUT: ["Privacy opt-out request", "Please explain and apply the available privacy opt-out relevant to my relationship with your service. Please confirm what the opt-out covers."],
  ERASURE: ["Personal data erasure request", "If you hold personal data about me, I request erasure where applicable. Please explain any exceptions and any categories you need to retain."],
  DELETE_ACCOUNT: ["Account deletion request", "If I have an account, I request deletion of that account. Please explain how to verify ownership, what deletion affects and what data may remain."],
} satisfies Record<Exclude<DraftApproval["action"], "REVOKE_PERMISSION" | "LOCAL_CLEANUP">, [string, string]>;

export function prepareRequestDraft(action: DraftApproval["action"]): DraftContent {
  if (action === "REVOKE_PERMISSION") return {
    subject: "Review app permissions",
    body: "Personal review note. Check whether this app still has access in the official account settings. Review what each permission allows before deciding whether to revoke it. Historical evidence cannot confirm current access.",
  };
  if (action === "LOCAL_CLEANUP") return {
    subject: "Review local browser data",
    body: "Personal review note. Check what site data is still stored in this browser and consider what local cleanup would affect, including sign-in. Local cleanup cannot establish what the company retains.",
  };
  const [subject, request] = companyRequests[action];
  return { subject, body: `Hello,\n\n${confirmation}\n\n${request}\n\n${verify}\n\nThank you.` };
}
