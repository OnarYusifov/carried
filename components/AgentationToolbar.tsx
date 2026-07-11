"use client";

import { useEffect, useState, type ComponentType } from "react";

export default function AgentationToolbar() {
  const [Toolbar, setToolbar] = useState<ComponentType | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    // Agentation is a development overlay that may access document at module
    // evaluation. Loading it after hydration keeps its DOM work out of Next's
    // server/client reconciliation pass.
    void import("agentation").then(({ Agentation }) => setToolbar(() => Agentation));
  }, []);

  return Toolbar ? <Toolbar /> : null;
}
