"use client";

import { useEffect, useState } from "react";
import { Agentation } from "agentation";

export default function AgentationToolbar() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setMounted(true), 1000);
    return () => window.clearTimeout(timer);
  }, []);

  if (process.env.NODE_ENV !== "development" || !mounted) return null;

  return <Agentation />;
}
