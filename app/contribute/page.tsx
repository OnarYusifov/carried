import AppHeader from "@/components/AppHeader";
import { BulkContributionPanel } from "@/components/ReplayContribution";

export const metadata = {
  title: "Contribute replays",
  description: "Upload VALORANT .vrf replay files for private storage and future match verification.",
};

export default async function ContributePage({ searchParams }: { searchParams: Promise<{ signIn?: string }> }) {
  const { signIn } = await searchParams;
  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 pb-16 md:px-7">
      <AppHeader />

      <header className="max-w-2xl pb-9 pt-10 md:pb-10 md:pt-12">
        {signIn === "success" && <p role="status" className="mb-5 rounded-lg border border-emerald-400/20 bg-emerald-400/[0.07] p-3 text-sm text-emerald-200">You’re signed in. New replay contributions will be saved to your account.</p>}
        {signIn === "failed" && <p role="alert" className="mb-5 rounded-lg border border-rose-400/20 bg-rose-400/[0.07] p-3 text-sm text-rose-200">This sign-in link is invalid or has expired. Ask an administrator for a new link.</p>}
        <h1 className="text-4xl font-normal leading-[1.04] tracking-[-0.04em] md:text-6xl">Contribute replays</h1>
        <p className="mt-3 max-w-xl text-base leading-7 text-muted-foreground">
          Choose the .vrf replay files saved on your computer. Each upload gets a progress page and a Riot-ID step, so trusted Match API facts can arrive before deep replay extraction finishes.
        </p>
      </header>

      <BulkContributionPanel />
    </main>
  );
}
