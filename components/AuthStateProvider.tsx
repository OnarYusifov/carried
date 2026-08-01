"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { PublicAuthUser } from "@/lib/auth/types";

interface AuthState {
  user: PublicAuthUser | null;
  setUser: (user: PublicAuthUser | null) => void;
}

const AuthStateContext = createContext<AuthState | null>(null);

export default function AuthStateProvider({
  children,
  initialUser,
}: {
  children: React.ReactNode;
  initialUser: PublicAuthUser | null;
}) {
  const [user, setUser] = useState(initialUser);

  useEffect(() => {
    setUser(initialUser);
  }, [initialUser]);

  const value = useMemo(() => ({ user, setUser }), [user]);
  return <AuthStateContext.Provider value={value}>{children}</AuthStateContext.Provider>;
}

export function useAuthState(): AuthState {
  const state = useContext(AuthStateContext);
  if (!state) throw new Error("useAuthState must be used inside AuthStateProvider.");
  return state;
}
