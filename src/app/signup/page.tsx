import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
export default function Signup() { return <main className="ay-auth-page"><div className="ay-auth-card"><Suspense><AuthForm mode="signup" /></Suspense></div></main>; }
