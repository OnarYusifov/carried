import type { Metadata } from "next";
import AppHeader from "@/components/AppHeader";
import AuthForm from "@/components/AuthForm";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Log in · VALORANT reports beta",
  description: "Log in to track replay contributions and unlock detailed replay reports.",
};

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 pb-12 md:px-7">
      <AppHeader />
      <div className="mx-auto grid min-h-[calc(100vh-8rem)] max-w-5xl items-center gap-8 py-10 lg:grid-cols-[1fr_26rem]">
        <section>
          <h1 className="max-w-xl text-4xl font-black tracking-[-0.04em] md:text-6xl">Keep every replay you contribute in one place.</h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-white/55 md:text-lg">Your public searches still work without an account. Log in when you want contribution history, levels, and detailed replay-derived reports.</p>
        </section>
        <Card>
          <CardHeader><CardTitle className="text-2xl">Welcome back</CardTitle></CardHeader>
          <CardContent><AuthForm mode="login" destination={next} /></CardContent>
        </Card>
      </div>
    </main>
  );
}
