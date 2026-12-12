import { GenerateInput } from "@/lib/contracts";

export const DecisionInput = GenerateInput.strict().extend({ serviceIds: GenerateInput.shape.serviceIds.max(10) })
  .transform(({ serviceIds }) => ({ serviceIds: serviceIds.map(id => id.toLowerCase()) }))
  .refine(({ serviceIds }) => new Set(serviceIds).size === serviceIds.length);
