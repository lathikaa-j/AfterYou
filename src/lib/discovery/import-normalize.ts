import { ImportInput, type Evidence } from "@/lib/contracts";
import { z } from "zod";

export const MAX_IMPORT_ITEMS = 100;
export const MAX_EMAIL_BYTES = 1024 * 1024;
export const MAX_HISTORY_BYTES = 2 * 1024 * 1024;

export type ImportItem = z.infer<typeof ImportInput>["items"][number];

export function compactText(value: string, max: number) {
  return value.replace(/[\x00-\x1f\x7f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function normalizeTimestamp(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.valueOf())) throw new Error("Invalid date");
  return date.toISOString();
}

export function normalizeImportItem(item: ImportItem): ImportItem {
  const sourceLabel = compactText(item.sourceLabel, 500);
  if (!sourceLabel) throw new Error("Source label is required");
  return { sourceLabel, observedAt: normalizeTimestamp(item.observedAt), excerpt: compactText(item.excerpt, 20000) };
}

export function fingerprint(sourceType: Evidence["sourceType"], item: ImportItem) {
  const normalized = normalizeImportItem(item);
  return JSON.stringify([sourceType, normalized.sourceLabel.toLowerCase(), normalized.observedAt, normalized.excerpt]);
}

export function deduplicateItems(sourceType: Evidence["sourceType"], items: ImportItem[]) {
  const seen = new Set<string>();
  const accepted: ImportItem[] = [];
  let duplicates = 0;
  for (const item of items) {
    const normalized = normalizeImportItem(item);
    const key = fingerprint(sourceType, normalized);
    if (seen.has(key)) duplicates++;
    else { seen.add(key); accepted.push(normalized); }
  }
  return { accepted, duplicates };
}

export function safeHostname(value: string) {
  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Unsupported URL");
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || !host.includes(".")) throw new Error("Invalid hostname");
  return host;
}
