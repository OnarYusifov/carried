import AppHeader from "@/components/AppHeader";
import { PlayerSearchForm } from "@/components/PlayerSearchForm";

export default function Home() {
  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 pb-10 md:px-7">
      <AppHeader />

      <header className="max-w-4xl pb-10 pt-12 md:pb-12 md:pt-16">
        <h1 className="text-balance text-4xl font-normal leading-[0.98] tracking-[-0.03em] sm:text-5xl md:text-7xl">
          <span className="block">Understand your matches.</span>
          <span className="mt-1 block text-foreground/70">Improve the next one.</span>
        </h1>
        <p className="mt-6 max-w-2xl text-base leading-7 text-muted-foreground md:text-lg md:leading-8">
          Search your Riot ID to review the current Act match by match, with ACS, K/D, damage delta, KAST, and a clear Carried verdict.
        </p>
      </header>

      <PlayerSearchForm />

      <footer className="mt-16 border-t border-border/40 py-6 text-center text-xs text-muted-foreground">
        Independent VALORANT analysis beta · not affiliated with Riot Games
      </footer>
    </main>
  );
}
