import "server-only";
import { lookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { gunzipSync } from "node:zlib";

const MAX_WIRE_BYTES = 512 * 1024;
const MAX_HTML_BYTES = 1024 * 1024;
const MAX_REDIRECTS = 3;
const MAX_ACTIVE = 2;
let active = 0;
const waiters: Array<() => void> = [];

export class PolicyFetchError extends Error {
  constructor(public readonly code: "URL" | "NETWORK" | "UNSUPPORTED" | "SIZE" | "TIMEOUT") {
    super("Policy document could not be retrieved safely.");
  }
}

export function isPublicIpv4(value: string): boolean {
  if (isIP(value) !== 4) return false;
  const parts = value.split(".").map(Number);
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224 || a === 169 && b === 254 ||
      a === 100 && b >= 64 && b <= 127 || a === 172 && b >= 16 && b <= 31 ||
      a === 192 && (b === 168 || b === 0 || b === 88 && c === 99) ||
      a === 198 && (b === 18 || b === 19 || b === 51 && c === 100) ||
      a === 203 && b === 0 && c === 113) return false;
  return true;
}

export function validatePolicyUrl(input: string): URL {
  let url: URL;
  try { url = new URL(input); } catch { throw new PolicyFetchError("URL"); }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!(["http:", "https:"] as string[]).includes(url.protocol) || url.username || url.password ||
      !host.includes(".") || host.length > 253 || host.includes(":") || host.includes("[") || isIP(host) !== 0 ||
      /(^|\.)(localhost|local|internal|invalid|test)$/.test(host) || url.port && !["80", "443"].includes(url.port)) {
    throw new PolicyFetchError("URL");
  }
  url.hash = "";
  return url;
}

async function resolvePublic(host: string, signal: AbortSignal): Promise<string> {
  let answers: LookupAddress[];
  try {
    answers = await Promise.race([lookup(host, { all: true, verbatim: true }), new Promise<LookupAddress[]>((_, reject) => {
      if (signal.aborted) { reject(new PolicyFetchError("TIMEOUT")); return; }
      signal.addEventListener("abort", () => reject(new PolicyFetchError("TIMEOUT")), { once: true });
    })]);
  }
  catch (error) { throw error instanceof PolicyFetchError ? error : new PolicyFetchError("NETWORK"); }
  // Conservative: reject the whole host if any answer is non-public or IPv6.
  if (!answers.length || answers.some(answer => answer.family !== 4 || !isPublicIpv4(answer.address))) {
    throw new PolicyFetchError("URL");
  }
  return answers[0].address;
}

async function acquire(): Promise<() => void> {
  if (active >= MAX_ACTIVE) await new Promise<void>(resolve => waiters.push(resolve));
  active++;
  return () => { active--; waiters.shift()?.(); };
}

function requestPinned(url: URL, address: string, signal: AbortSignal): Promise<{ status: number; location: string | undefined; type: string; encoding: string; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    const req = transport.request(url, {
      method: "GET", signal, timeout: 7000, agent: false, family: 4,
      lookup: (_hostname, _options, callback) => callback(null, address, 4),
      headers: { Accept: "text/html, text/plain;q=0.8", "Accept-Encoding": "identity, gzip", "User-Agent": "AfterYou-PolicyReader/1.0" },
    }, response => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_WIRE_BYTES) { response.destroy(new PolicyFetchError("SIZE")); return; }
        chunks.push(chunk);
      });
      response.on("end", () => resolve({ status: response.statusCode || 0,
        location: response.headers.location, type: String(response.headers["content-type"] || ""),
        encoding: String(response.headers["content-encoding"] || "identity").toLowerCase(), body: Buffer.concat(chunks) }));
      response.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new PolicyFetchError("TIMEOUT")));
    req.on("error", reject);
    req.end();
  });
}

export type PolicyDocument = { url: string; html: string; retrievedAt: string };
export async function fetchPolicyDocument(input: string, signal?: AbortSignal): Promise<PolicyDocument> {
  const release = await acquire();
  const deadline = AbortSignal.timeout(15_000);
  const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
  try {
    let url = validatePolicyUrl(input);
    const initialOrigin = url.origin;
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
      if (combined.aborted) throw new PolicyFetchError("TIMEOUT");
      const address = await resolvePublic(url.hostname, combined);
      const response = await requestPinned(url, address, combined);
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        if (redirects === MAX_REDIRECTS || !response.location) throw new PolicyFetchError("URL");
        const next = validatePolicyUrl(new URL(response.location, url).toString());
        if (next.origin !== initialOrigin) throw new PolicyFetchError("URL");
        url = next; continue;
      }
      if (response.status !== 200) throw new PolicyFetchError("NETWORK");
      if (!/^text\/(html|plain)(?:;|$)/i.test(response.type)) throw new PolicyFetchError("UNSUPPORTED");
      let body: Buffer;
      try {
        body = response.encoding === "identity" ? response.body : response.encoding === "gzip"
          ? gunzipSync(response.body, { maxOutputLength: MAX_HTML_BYTES + 1 }) : Buffer.alloc(0);
      } catch { throw new PolicyFetchError("SIZE"); }
      if (!body.length || body.length > MAX_HTML_BYTES) throw new PolicyFetchError(response.encoding === "identity" || response.encoding === "gzip" ? "SIZE" : "UNSUPPORTED");
      return { url: url.toString(), html: new TextDecoder("utf-8", { fatal: true }).decode(body), retrievedAt: new Date().toISOString() };
    }
    throw new PolicyFetchError("URL");
  } catch (error) {
    if (error instanceof PolicyFetchError) throw error;
    throw new PolicyFetchError(combined.aborted ? "TIMEOUT" : "NETWORK");
  } finally { release(); }
}

