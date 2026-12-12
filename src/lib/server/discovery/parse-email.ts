import "server-only";
import { simpleParser } from "mailparser";
import { MAX_EMAIL_BYTES, compactText, normalizeTimestamp, type ImportItem } from "@/lib/discovery/import-normalize";

export async function parseEmlFile(bytes: Uint8Array): Promise<ImportItem> {
  if (!bytes.length || bytes.length > MAX_EMAIL_BYTES) throw new Error("Unsupported email file size");
  const mail = await simpleParser(Buffer.from(bytes), { skipHtmlToText: true, skipTextToHtml: true, skipImageLinks: true, maxHtmlLengthToParse: 0 });
  const address = mail.from?.value[0]?.address;
  if (!address || !mail.date || !mail.subject) throw new Error("Email headers are incomplete");
  const domain = address.split("@").at(-1)?.toLowerCase();
  if (!domain || !domain.includes(".")) throw new Error("Invalid sender domain");
  const category = /receipt|invoice|order/i.test(mail.subject) ? "receipt" : /verify|confirm/i.test(mail.subject) ? "verification" : /welcome|sign.?up|register/i.test(mail.subject) ? "registration" : /subscri/i.test(mail.subject) ? "subscription" : "message";
  return { sourceLabel: compactText(`${domain} ${category} email`, 500), observedAt: normalizeTimestamp(mail.date), excerpt: `Imported ${category} email from ${domain}; content and account status unverified.` };
}
