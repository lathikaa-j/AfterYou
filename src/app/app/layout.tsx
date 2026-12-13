import Link from "next/link";
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const links = [
    ["Dashboard", "/app"], ["Import evidence", "/app/discovery/import"],
    ["Discovery", "/app/discovery"], ["Digital footprint", "/app/footprint"],
    ["Privacy preferences", "/preferences"], ["Recommendations", "/recommendations"],
  ];
  return <><nav aria-label="Application" className="border-b px-4 py-3"><ul className="flex flex-wrap gap-3">{links.map(([label, href]) => <li key={href}><Link className="rounded underline focus-visible:outline-2 focus-visible:outline-offset-2" href={href}>{label}</Link></li>)}</ul></nav>{children}</>;
}
