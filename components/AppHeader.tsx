"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Gauge, LogIn, Radio, Search, UploadCloud, UserRound } from "lucide-react";
import { useAuthState } from "@/components/AuthStateProvider";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

export default function AppHeader({ className }: { className?: string }) {
  const { user } = useAuthState();
  const pathname = usePathname();

  const searchActive = pathname === "/" || pathname.startsWith("/profile/") || pathname.startsWith("/match/");
  const contributeActive = pathname.startsWith("/contribute");
  const overlayActive = pathname.startsWith("/overlay");
  const accountActive = user ? pathname.startsWith("/account") : pathname.startsWith("/login") || pathname.startsWith("/register");
  const adminActive = pathname.startsWith("/admin/replay-lab");

  const navLinkClass = (active: boolean) => cn(
    buttonVariants({ variant: "ghost", size: "sm" }),
    "relative min-h-11 min-w-11 bg-transparent px-2 text-muted-foreground hover:bg-transparent hover:text-foreground aria-expanded:bg-transparent sm:px-3",
    active && "text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-primary",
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
        <Link href="/overlay" aria-label="Stream overlay" aria-current={overlayActive ? "page" : undefined} className={navLinkClass(overlayActive)}>
          <Radio aria-hidden="true" className="size-4" />
          <span className="hidden sm:inline">Overlay</span>
        </Link>
        {user && (user.role === "reviewer" || user.role === "admin") && (
          <Link href="/admin/replay-lab" aria-label="Replay lab" aria-current={adminActive ? "page" : undefined} className={navLinkClass(adminActive)}>
            <Gauge aria-hidden="true" className="size-4" />
            <span className="hidden md:inline">Replay lab</span>
          </Link>
        )}
        {user ? (
          <Link href="/account" aria-current={accountActive ? "page" : undefined} className={navLinkClass(accountActive)}>
            <UserRound aria-hidden="true" className="size-4" />
            <span className="max-w-24 truncate">{user.handle}</span>
          </Link>
        ) : (
          <Link href="/login" aria-current={accountActive ? "page" : undefined} className={navLinkClass(accountActive)}>
            <LogIn aria-hidden="true" className="size-4" />
            <span>Log in</span>
          </Link>
        )}
      </nav>
    </header>
  );
}
