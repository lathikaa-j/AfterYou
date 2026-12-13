import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
export default function Login() { return <main className="ay-auth-page"><div className="ay-auth-card"><Suspense><AuthForm mode="login" /></Suspense></div></main>; }
