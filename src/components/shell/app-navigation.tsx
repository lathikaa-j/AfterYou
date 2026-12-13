"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  ["Dashboard", "/app"], ["Import evidence", "/app/discovery/import"],
  ["Discovery", "/app/discovery"], ["Digital footprint", "/app/footprint"],
  ["Privacy preferences", "/preferences"], ["Recommendations", "/recommendations"],
] as const;

export function AppNavigation() {
  const path = usePathname();
  return <nav className="ay-app-nav" aria-label="Application">{links.map(([label, href]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}</nav>;
}
