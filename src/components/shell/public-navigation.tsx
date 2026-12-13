"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export function PublicNavigation() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function closeOnEscape(event: KeyboardEvent) { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);
  return <nav className="ay-public-nav" aria-label="Public"><Link className="ay-brand text-xl" href="/">AfterYou<span aria-hidden="true"> ✳</span></Link><div className="ay-public-links"><a href="#how-it-works">How it works</a><a href="#trust">Our approach</a><Link href="/login">Log in</Link><Link className="ay-pill ay-pill-light" style={{ color:"var(--ay-navy-950)" }} href="/signup">Get started</Link></div><button ref={trigger} className="ay-public-menu-trigger" type="button" aria-expanded={open} aria-controls="ay-public-menu" onClick={() => setOpen(value => !value)}>{open ? "Close" : "Menu"}</button>{open && <div id="ay-public-menu" className="ay-public-menu"><a href="#how-it-works" onClick={() => setOpen(false)}>How it works</a><a href="#trust" onClick={() => setOpen(false)}>Our approach</a><a href="#faq" onClick={() => setOpen(false)}>Questions</a><Link href="/login" onClick={() => setOpen(false)}>Log in</Link><Link href="/signup" onClick={() => setOpen(false)}>Get started</Link></div>}</nav>;
}
