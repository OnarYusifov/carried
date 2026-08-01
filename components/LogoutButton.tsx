"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function LogoutButton() {
  const router = useRouter();
  return (
    <Button variant="ghost" onClick={async () => {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/");
      router.refresh();
    }}>
      <LogOut className="size-4" /> Log out
    </Button>
  );
}
