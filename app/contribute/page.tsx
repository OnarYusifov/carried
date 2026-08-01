import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { BulkContributionPanel } from "@/components/ReplayContribution";
import { Badge } from "@/components/ui/badge";

export const metadata = {
  title: "Contribute replays · Carried",
  description: "Contribute VALORANT replay files to help Carried build a trustworthy match-level dataset.",
};

export default async function ContributePage({ searchParams }: { searchParams: Promise<{ signIn?: string }> }) {
  const { signIn } = await searchParams;
  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 py-7 md:px-7 md:py-10">
      <nav className="flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2 text-sm text-white/50 hover:text-white"><ArrowLeft className="size-4" /> Back to player search</Link>
        <span className="text-lg font-extrabold tracking-tight">CARRIED<span className="text-sky-300">.GG</span></span>
      </nav>

      <header className="max-w-3xl py-12 md:py-16">
        {signIn === "success" && <p role="status" className="mb-5 rounded-lg border border-emerald-400/20 bg-emerald-400/[0.07] p-3 text-sm text-emerald-200">Signed in successfully. Your new contributions will be attached to this account.</p>}
        {signIn === "failed" && <p role="alert" className="mb-5 rounded-lg border border-rose-400/20 bg-rose-400/[0.07] p-3 text-sm text-rose-200">That sign-in link is invalid or expired. Request a new invitation link from an administrator.</p>}
        <Badge><LockKeyhole className="mr-1 size-3" /> Private raw storage</Badge>
        <h1 className="mt-5 text-4xl font-black tracking-tight md:text-6xl">Help build the match truth.</h1>
        <p className="mt-5 max-w-2xl text-base leading-7 text-white/55 md:text-lg">
          Upload the VALORANT replays you already have. Carried verifies each file, reads its real Match ID, and organizes it under the correct match record for later roster and PUUID reconciliation.
        </p>
      </header>

      <BulkContributionPanel />
    </main>
  );
}
