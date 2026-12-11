"use client";
import { useEffect, useState } from "react";
import { contractRequest } from "@/lib/client/api";
import { isMockApiEnabled } from "@/lib/client/config";
export default function MockSmoke() {
  const [message, setMessage] = useState("Loading synthetic session…");
  useEffect(() => {
    if (!isMockApiEnabled()) return;
    contractRequest("signIn", { body: { identity: "synthetic-user" } })
      .then(session => contractRequest("dashboard").then(dashboard => setMessage(`${session.email}: ${dashboard.services} synthetic services`)))
      .catch(error => setMessage(`Mock smoke failed: ${error.message}`));
  }, []);
  if (!isMockApiEnabled()) return <main>Mock smoke is available in development mock mode only.</main>;
  return <main><h1>AfterYou synthetic mock smoke</h1><p role="status">{message}</p></main>;
}
