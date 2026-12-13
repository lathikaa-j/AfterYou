import Link from "next/link";
import { isMockApiEnabled } from "@/lib/client/config";
import { AppNavigation } from "@/components/shell/app-navigation";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen"><header className="ay-app-topbar"><Link className="ay-brand text-xl" href="/app">AfterYou<span aria-hidden="true"> ✳</span></Link>{isMockApiEnabled() && <span className="ay-demo-label">Synthetic demo data</span>}<Link className="ay-app-about text-sm font-semibold" href="/">About AfterYou</Link></header><div className="ay-app-grid"><AppNavigation /><div className="ay-app-content">{children}</div></div></div>;
}
