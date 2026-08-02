"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useAuthState } from "@/components/AuthStateProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth/client";

export default function AuthForm({ mode, destination = "/account" }: {
  mode: "login" | "register";
  destination?: string;
}) {
  const router = useRouter();
  const { setUser } = useAuthState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email") || "");
    const password = String(fields.get("password") || "");
    try {
      const result = registering
        ? await authClient.signUp.email({
          name: String(fields.get("handle") || ""),
          email,
          password,
        })
        : await authClient.signIn.email({ email, password });
      if (result.error) throw new Error(result.error.message || "Account request failed.");
      if (!result.data?.user) throw new Error("The account session could not be started. Please try again.");
      setUser({ id: result.data.user.id, handle: result.data.user.name });
      router.push(safeDestination(destination));
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Account request failed.");
    } finally {
      setBusy(false);
    }
  }

  const registering = mode === "register";
  return (
    <form onSubmit={submit} className="space-y-5" aria-busy={busy}>
      {registering && (
        <div className="space-y-2">
          <Label htmlFor="handle">Public contributor handle</Label>
          <Input id="handle" name="handle" autoComplete="username" minLength={3} maxLength={24} pattern="[A-Za-z0-9._-]+" required placeholder="e.g. yunar" />
          <p className="text-xs leading-5 text-muted-foreground">Shown on the beta contributor leaderboard. Letters, numbers, dots, dashes, and underscores only.</p>
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" maxLength={320} required placeholder="you@example.com" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Input id="password" name="password" type="password" autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 10 : 1} maxLength={128} required />
        {registering && <p className="text-xs leading-5 text-muted-foreground">Use at least 10 characters with a letter and a number.</p>}
      </div>
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin" />}
        {registering ? "Create contributor account" : "Log in"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        {registering ? "Already have an account?" : "New to the beta?"}{" "}
        <Link className="font-semibold text-sky-300 hover:text-sky-200" href={`${registering ? "/login" : "/register"}?next=${encodeURIComponent(safeDestination(destination))}`}>
          {registering ? "Log in" : "Register"}
        </Link>
      </p>
    </form>
  );
}

function safeDestination(value: string): string {
  return value.startsWith("/") && !value.startsWith("//") ? value : "/account";
}
