"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogIn, Search, UploadCloud, UserRound } from "lucide-react";
import { useAuthState } from "@/components/AuthStateProvider";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

export default function AppHeader({ className }: { className?: string }) {
  const { user } = useAuthState();
  const pathname = usePathname();

  const searchActive = pathname === "/" || pathname.startsWith("/profile/") || pathname.startsWith("/match/");
  const contributeActive = pathname.startsWith("/contribute");
  const accountActive = user ? pathname.startsWith("/account") : pathname.startsWith("/login") || pathname.startsWith("/register");

  const navLinkClass = (active: boolean, variant: "ghost" | "secondary" = "ghost") => cn(
    buttonVariants({ variant, size: "sm" }),
    "min-h-11 min-w-11 px-2 text-muted-foreground sm:px-3",
    active && "bg-muted text-foreground",
  );

  return (
    <header className={cn("flex min-h-14 items-center justify-between gap-3 border-b border-white/[0.08]", className)}>
      <Link href="/" aria-label="Carried home" className="flex min-h-11 items-center gap-2 rounded-lg text-sm font-black tracking-[-0.02em] text-foreground">
        <span aria-hidden="true" className="grid size-7 place-items-center rounded-lg bg-primary text-xs text-primary-foreground">C</span>
        <span className="hidden sm:inline">CARRIED</span>
        <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">beta</span>
      </Link>
      <nav aria-label="Primary navigation" className="flex items-center gap-1">
        <Link href="/" aria-label="Search players" aria-current={searchActive ? "page" : undefined} className={navLinkClass(searchActive)}>
          <Search aria-hidden="true" className="size-4" />
          <span className="hidden sm:inline">Search</span>
        </Link>
        <Link href="/contribute" aria-label="Contribute replays" aria-current={contributeActive ? "page" : undefined} className={navLinkClass(contributeActive)}>
          <UploadCloud aria-hidden="true" className="size-4" />
          <span className="hidden sm:inline">Contribute</span>
        </Link>
        {user ? (
          <Link href="/account" aria-current={accountActive ? "page" : undefined} className={navLinkClass(accountActive, "secondary")}>
            <UserRound aria-hidden="true" className="size-4" />
            <span className="max-w-24 truncate">{user.handle}</span>
          </Link>
        ) : (
          <Link href="/login" aria-current={accountActive ? "page" : undefined} className={navLinkClass(accountActive, "secondary")}>
            <LogIn aria-hidden="true" className="size-4" />
            <span>Log in</span>
          </Link>
        )}
      </nav>
    </header>
  );
}
