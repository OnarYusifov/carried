import type { Metadata } from "next";
import AppHeader from "@/components/AppHeader";
import AuthForm from "@/components/AuthForm";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Create a contributor account to track retained VALORANT replays and beta rewards.",
};

export default async function RegisterPage({ searchParams }: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 pb-12 md:px-7">
      <AppHeader />
      <div className="mx-auto grid min-h-[calc(100vh-8rem)] max-w-5xl items-center gap-8 py-10 lg:grid-cols-[1fr_26rem]">
        <section>
          <h1 className="max-w-xl text-4xl font-normal leading-[1.04] tracking-[-0.04em] md:text-6xl">Help build the replay dataset. Get credit for it.</h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-muted-foreground md:text-lg">Each first-retained replay earns 100 XP. Duplicate files do not create extra credit, so the beta leaderboard rewards useful contributions.</p>
        </section>
        <Card>
          <CardHeader><CardTitle className="text-2xl">Create an account</CardTitle></CardHeader>
          <CardContent><AuthForm mode="register" destination={next} /></CardContent>
        </Card>
      </div>
    </main>
  );
}
