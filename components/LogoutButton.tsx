"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { useAuthState } from "@/components/AuthStateProvider";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";

export default function LogoutButton() {
  const router = useRouter();
  const { setUser } = useAuthState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div>
      <Button variant="ghost" disabled={busy} onClick={async () => {
        if (busy) return;
        setBusy(true);
        setError("");
        const result = await authClient.signOut();
        if (result.error) {
          setError(result.error.message || "Could not log out. Please try again.");
          setBusy(false);
          return;
        }
        setUser(null);
        router.push("/");
        router.refresh();
      }}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
        {busy ? "Logging out…" : "Log out"}
      </Button>
      {error && <p role="alert" className="mt-2 text-xs text-rose-300">{error}</p>}
    </div>
  );
}
