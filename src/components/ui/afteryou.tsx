import Link from "next/link";
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

export function Wordmark({ light = false }: { light?: boolean }) {
  return <Link className="ay-brand text-xl" style={{ color: light ? "white" : "var(--ay-cobalt-600)" }} href="/">AfterYou<span aria-hidden="true"> ✳</span></Link>;
}

export function ActionButton({ variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" }) {
  return <button {...props} className={`ay-action ay-action-${variant} ${className}`} />;
}

export function SurfaceCard({ children, className = "", ...props }: HTMLAttributes<HTMLElement>) {
  return <article {...props} className={`ay-story-card ${className}`}>{children}</article>;
}

export function MetricCard({ label, value, href, synthetic = false }: { label: string; value: number | "Unavailable"; href?: string; synthetic?: boolean }) {
  const content = <>{synthetic && <span className="ay-demo-label">Synthetic</span>}<h2 className="mt-4 text-sm font-medium text-ay-muted">{label}</h2><p className="mt-3 text-3xl font-semibold tabular-nums">{value}</p></>;
  const className = "block rounded-[20px] border border-ay-border bg-white p-5 no-underline text-ay-ink shadow-ay-card";
  return href ? <Link className={className} href={href}>{content}</Link> : <div className={className}>{content}</div>;
}

const toneColors = { success: "var(--ay-success)", warning: "var(--ay-warning)", danger: "var(--ay-danger)", info: "var(--ay-info)" } as const;
export function StatusLabel({ children, tone = "info" }: { children: ReactNode; tone?: keyof typeof toneColors }) {
  return <span className="ay-status-label" style={{ color: toneColors[tone] }}>{children}</span>;
}

export function ProvenanceLabel({ certainty, source, observedAt }: { certainty: "OBSERVED" | "DECLARED" | "INFERRED" | "UNKNOWN"; source: string; observedAt?: string }) {
  return <span className="ay-status-label" title={observedAt ? `${source} · ${observedAt}` : source}>{certainty} · {source}{observedAt && <> · <time dateTime={observedAt}>{observedAt}</time></>}</span>;
}

export function StatePanel({ title, children, kind = "info" }: { title: string; children: ReactNode; kind?: "info" | "error" | "empty" | "unavailable" }) {
  return <section className="ay-story-card" aria-label={title} role={kind === "error" ? "alert" : undefined}><h2 className="text-lg">{title}</h2><div className="mt-2 text-ay-muted">{children}</div></section>;
}

export function LoadingSkeleton({ label = "Loading" }: { label?: string }) {
  return <div className="ay-loading-skeleton" role="status" aria-label={label}><span className="sr-only">{label}</span></div>;
}
