import "server-only";
import { z } from "zod";
import { MAX_HISTORY_BYTES, MAX_IMPORT_ITEMS, normalizeTimestamp, safeHostname, type ImportItem } from "@/lib/discovery/import-normalize";

const visit = z.object({ url: z.string(), title: z.string().optional(), time_usec: z.string().regex(/^\d+$/) });
const takeout = z.object({ "Browser History": z.array(visit).min(1).max(MAX_IMPORT_ITEMS) });

export function parseChromeTakeoutHistory(bytes: Uint8Array): ImportItem[] {
  if (!bytes.length || bytes.length > MAX_HISTORY_BYTES) throw new Error("Unsupported history file size");
  let raw: unknown;
  try { raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { throw new Error("Invalid history JSON"); }
  const parsed = takeout.safeParse(raw);
  if (!parsed.success) throw new Error("Unsupported history export");
  return parsed.data["Browser History"].map(item => {
    const host = safeHostname(item.url);
    const micros = BigInt(item.time_usec);
    const millis = micros / BigInt(1000);
    if (millis > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Invalid history timestamp");
    const observedAt = normalizeTimestamp(new Date(Number(millis)));
    return { sourceLabel: host, observedAt, excerpt: `Browser visit to ${host}. Account status unknown.` };
  });
}
