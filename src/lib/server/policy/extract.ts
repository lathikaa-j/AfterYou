import "server-only";
import { createHash } from "node:crypto";
import * as cheerio from "cheerio";
import { z } from "zod";
import type { PolicyDocument } from "./fetch";

export const PolicyPassage = z.object({ id: z.string(), heading: z.string(), text: z.string().min(1), url: z.url() });
export type PolicyPassage = z.infer<typeof PolicyPassage>;
export type ExtractedPolicy = { url: string; retrievedAt: string; title: string | null; effectiveDate: string | null;
  fingerprint: string; passages: PolicyPassage[]; incompleteCoverage: boolean };
const MAX_TEXT = 30_000;
const MAX_PASSAGES = 60;

export function extractPolicy(document: PolicyDocument): ExtractedPolicy {
  const $ = cheerio.load(document.html);
  $("script,style,noscript,form,nav,footer,header,iframe,svg,button,input,textarea,template").remove();
  const title = $("title").first().text().replace(/\s+/g, " ").trim().slice(0, 300) || null;
  const root = $("main,article,[role='main']").first();
  const container = root.length ? root : $("body");
  if (!container.length) throw new Error("Unsupported policy document");
  const passages: PolicyPassage[] = [];
  let heading = "Policy";
  let length = 0;
  let incompleteCoverage = false;
  container.find("h1,h2,h3,h4,p,li").each((_index, element) => {
    const tag = element.tagName.toLowerCase();
    const text = $(element).text().replace(/\s+/g, " ").trim();
    if (!text) return;
    if (tag.startsWith("h")) { heading = text.slice(0, 160); return; }
    if (length + text.length > MAX_TEXT || passages.length >= MAX_PASSAGES) { incompleteCoverage = true; return false; }
    const id = `p${passages.length + 1}-${createHash("sha256").update(text).digest("hex").slice(0, 8)}`;
    passages.push({ id, heading, text, url: document.url });
    length += text.length;
  });
  if (!passages.length) throw new Error("No readable policy passages");
  const fingerprint = createHash("sha256").update(document.html, "utf8").digest("hex");
  const match = passages.map(item => item.text).join(" ").match(/(?:effective|last updated)\s*(?:date)?\s*[:\-]?\s*(\d{4}-\d{2}-\d{2}|[A-Za-z]+\s+\d{1,2},?\s+\d{4})/i);
  return { url: document.url, retrievedAt: document.retrievedAt, title, effectiveDate: match?.[1] || null,
    fingerprint, passages, incompleteCoverage };
}
