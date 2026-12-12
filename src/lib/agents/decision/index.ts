import { z } from "zod";
import { AiProviderError, type AiProvider } from "@/lib/ai/provider";
import { Evidence, EvidenceClass, Id, Preferences, Relationship, type Recommendation } from "@/lib/contracts";

export const DecisionContext = z.array(z.object({
  owner: Id,
  id: Id,
  relationship: Relationship,
  essential: z.boolean(),
  evidence: z.array(z.object({ id: Id, source: Evidence.shape.sourceType, synthetic: z.boolean() })).max(50),
  findings: z.array(z.object({ classification: EvidenceClass, evidenceIds: z.array(Id).max(50) })).max(20),
})).max(10);

export type RecommendationDraft = Pick<Recommendation, "serviceId" | "action" | "rationale" | "evidenceIds">;
type Option = { draft: RecommendationDraft; sources: z.infer<typeof Evidence.shape.sourceType>[]; classes: z.infer<typeof EvidenceClass>[] };

const selection = z.strictObject({ choices: z.array(z.string()).max(10) });
const explain = {
  ACCESS: "Review an access request to clarify what the service holds. If access is important, first review the account settings or contact the provider.",
  REVOKE_PERMISSION: "Review connected-app settings and consider revoking the permission if it is still active. You could first check which features rely on the connection.",
  LOCAL_CLEANUP: "Review local browser data for this service. Consider leaving sign-in data in place if you still need it. Local cleanup does not remove data held by the provider.",
} as const;

function evidenceClass(source: z.infer<typeof Evidence.shape.sourceType>): z.infer<typeof EvidenceClass> {
  if (source === "BROWSER" || source === "EMAIL" || source === "OAUTH") return "OBSERVED";
  if (source === "MANUAL" || source === "COMPANY_RESPONSE") return "DECLARED";
  return "UNKNOWN";
}

function buildOptions(context: z.infer<typeof DecisionContext>, preferences: Preferences) {
  const groups = new Map<string, Option[]>();
  const protectedIds = new Set(preferences.protectedServiceIds.map(id => id.toLowerCase()));
  for (const service of context) {
    const protectedService = service.essential || protectedIds.has(service.id.toLowerCase());
    const real = service.evidence.filter(item => !item.synthetic);
    const browser = real.filter(item => item.source === "BROWSER");
    const connection = real.filter(item => item.source === "OAUTH");
    const relationshipEvidence = real.filter(item => ["EMAIL", "OAUTH", "MANUAL", "COMPANY_RESPONSE"].includes(item.source));
    const options: Option[] = [];

    function add(action: keyof typeof explain, support: typeof real) {
      if (!support.length) return;
      const ids = [...new Set(support.map(item => item.id))];
      const policy = service.findings.filter(finding => finding.evidenceIds.some(id => ids.includes(id)));
      const sources = [...new Set(support.map(item => item.source))];
      const classes = [...new Set(support.map(item => evidenceClass(item.source)))];
      const policyClasses = [...new Set(policy.map(finding => finding.classification))];
      const rationale = [
        `${classes.join(" / ")} source evidence (${sources.join(", ")}) supports reviewing this option.`,
        ...(policyClasses.length ? [`Linked policy findings are labelled ${policyClasses.join(" / ")} and provide context only.`] : []),
        "The suggested action is INFERRED. Current account state and provider retention are UNKNOWN.",
        explain[action],
        ...(protectedService ? ["This service is protected or essential. Preserve access and review consequences before changing anything."] : []),
      ].join(" ");
      options.push({ draft: { serviceId: service.id, action, rationale, evidenceIds: ids }, sources, classes: [...new Set([...classes, ...policyClasses])] });
    }

    if (service.relationship === "OAUTH" && !protectedService) add("REVOKE_PERMISSION", connection);
    if (["ACCOUNT", "OAUTH", "SUBSCRIPTION"].includes(service.relationship)) add("ACCESS", relationshipEvidence);
    if ((service.relationship === "GUEST" || service.relationship === "UNKNOWN") && !protectedService) add("LOCAL_CLEANUP", browser);
    if (options.length) groups.set(service.id, options);
  }
  return groups;
}

/** The provider can only select server-vetted options. Its text and IDs never become recommendations. */
export async function generateDecisionDrafts(input: {
  owner: string;
  context: z.infer<typeof DecisionContext>;
  preferences: Preferences;
  getProvider: () => AiProvider;
  signal?: AbortSignal;
}): Promise<RecommendationDraft[]> {
  const { owner, signal } = input;
  const context = DecisionContext.safeParse(input.context);
  const preferences = Preferences.safeParse(input.preferences);
  if (!Id.safeParse(owner).success || !context.success || !preferences.success || preferences.data.userId !== owner ||
      context.data.some(service => service.owner !== owner) || new Set(context.data.map(service => service.id)).size !== context.data.length) {
    throw new Error("Decision context ownership or shape is invalid.");
  }
  if (signal?.aborted) throw new AiProviderError("CANCELLED", "Decision cancelled.");
  const groups = buildOptions(context.data, preferences.data);
  if (!preferences.data.allowExternalAi || !groups.size) return [...groups.values()].map(([first]) => first.draft);

  // Redaction is an allowlist projection. Both preference modes exclude all identifiers, text, and dates.
  const options = new Map<string, Option>();
  const promptRows = [...groups.values()].map((group, index) => ({
    group: `g${index + 1}`,
    options: group.map(option => {
      const code = `o${options.size + 1}`;
      options.set(code, option);
      return { code, action: option.draft.action, sources: option.sources, classifications: option.classes };
    }),
  }));
  const prompt = [
    "Select at most one option code per group, or omit a group when uncertain. Return only choices.",
    "These are historical source categories. They do not establish current accounts or data retention.",
    JSON.stringify(promptRows),
  ].join("\n");
  let raw: unknown;
  try {
    raw = await input.getProvider().generate({ task: "reasoning", prompt, schema: selection, timeoutMs: 15_000, maxRetries: 1, signal });
  } catch (error) {
    throw new AiProviderError(signal?.aborted ? "CANCELLED" : error instanceof AiProviderError ? error.code : "UNAVAILABLE",
      "Decision analysis could not be completed.");
  }
  if (signal?.aborted) throw new AiProviderError("CANCELLED", "Decision cancelled.");
  const parsed = selection.safeParse(raw);
  if (!parsed.success) throw new AiProviderError("INVALID_OUTPUT", "Decision output was invalid.");
  const decisions = new Map<string, RecommendationDraft>();
  for (const code of parsed.data.choices) {
    const draft = options.get(code)?.draft;
    if (!draft || decisions.has(draft.serviceId)) throw new AiProviderError("INVALID_OUTPUT", "Decision output was invalid.");
    decisions.set(draft.serviceId, draft);
  }
  return [...decisions.values()];
}
