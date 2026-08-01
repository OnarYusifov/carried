"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LogIn, Search, UploadCloud, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

type Session = {
  authenticated: boolean;
  user: { handle: string } | null;
};

export default function AppHeader({ className }: { className?: string }) {
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : null)
      .then((value) => { if (active && value) setSession(value); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  return (
    <header className={cn("flex min-h-14 items-center justify-between gap-3 border-b border-white/[0.08]", className)}>
      <Link href="/" className="flex min-h-11 items-center gap-2 rounded-md text-sm font-black tracking-[-0.02em] text-white">
        <span className="grid size-7 place-items-center rounded-md bg-emerald-300 text-xs text-emerald-950">V</span>
        <span className="hidden sm:inline">VALORANT REPORTS</span>
        <span className="text-xs font-semibold uppercase tracking-widest text-white/35">beta</span>
      </Link>
      <nav aria-label="Primary navigation" className="flex items-center gap-1">
        <Link href="/" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "min-h-11 px-2 sm:px-3")}>
          <Search aria-hidden="true" className="size-4" />
          <span className="hidden sm:inline">Search</span>
        </Link>
        <Link href="/contribute" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "min-h-11 px-2 sm:px-3")}>
          <UploadCloud aria-hidden="true" className="size-4" />
          <span className="hidden sm:inline">Contribute</span>
        </Link>
        {session?.authenticated ? (
          <Link href="/account" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "min-h-11 px-2 sm:px-3")}>
            <UserRound aria-hidden="true" className="size-4" />
            <span className="max-w-24 truncate">{session.user?.handle || "Account"}</span>
          </Link>
        ) : (
          <Link href="/login" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "min-h-11 px-2 sm:px-3")}>
            <LogIn aria-hidden="true" className="size-4" />
            <span>Log in</span>
          </Link>
        )}
      </nav>
    </header>
  );
}
