import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { ImportInput } from "@/lib/contracts";
import { normalizeImportItem } from "@/lib/discovery/import-normalize";

export type NormalizedImport = z.infer<typeof ImportInput>;

/** Stable, owner-scoped operation ID. Item order and exact duplicates do not change the request. */
export function prepareImport(owner: string, input: NormalizedImport) {
  const items = input.items.map(normalizeImportItem);
  const keyed = new Map(items.map(item => [JSON.stringify([input.sourceType, item.sourceLabel, item.observedAt, item.excerpt]), item]));
  const canonicalItems = [...keyed.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, item]) => item);
  const serial = JSON.stringify(["afteryou.import.v1", owner.toLowerCase(), input.sourceType, canonicalItems.map(item => [item.sourceLabel, item.observedAt, item.excerpt])]);
  const bytes = createHash("sha256").update(serial).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString("hex");
  const jobId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return { jobId, sourceType: input.sourceType, items: canonicalItems, duplicateCount: items.length - canonicalItems.length };
}
