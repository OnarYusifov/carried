import AppHeader from "@/components/AppHeader";
import { BulkContributionPanel } from "@/components/ReplayContribution";

export const metadata = {
  title: "Contribute replays · VALORANT reports beta",
  description: "Contribute compact VALORANT replay files to help build a trustworthy match-level dataset.",
};

export default async function ContributePage({ searchParams }: { searchParams: Promise<{ signIn?: string }> }) {
  const { signIn } = await searchParams;
  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 pb-16 md:px-7">
      <AppHeader />

      <header className="max-w-3xl py-10 md:py-14">
        {signIn === "success" && <p role="status" className="mb-5 rounded-lg border border-emerald-400/20 bg-emerald-400/[0.07] p-3 text-sm text-emerald-200">Signed in successfully. Your new contributions will be attached to this account.</p>}
        {signIn === "failed" && <p role="alert" className="mb-5 rounded-lg border border-rose-400/20 bg-rose-400/[0.07] p-3 text-sm text-rose-200">That sign-in link is invalid or expired. Request a new invitation link from an administrator.</p>}
        <h1 className="text-4xl font-black tracking-[-0.04em] md:text-6xl">Help build the match truth.</h1>
        <p className="mt-5 max-w-2xl text-base leading-7 text-white/55 md:text-lg">
          Upload any VALORANT replays you already have. We retain the compact raw files now, preserve their match context when known, and defer expensive extraction until the collection foundation is ready.
        </p>
      </header>

      <BulkContributionPanel />
    </main>
  );
}
