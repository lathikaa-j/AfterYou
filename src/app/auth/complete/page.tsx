import { Suspense } from "react";
import { CompleteConfirmation } from "@/components/complete-confirmation";
export default function Complete() { return <main className="ay-auth-page"><div className="ay-auth-card"><Suspense><CompleteConfirmation /></Suspense></div></main>; }
