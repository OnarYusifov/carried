"use client";

import { useState } from "react";

export default function Tooltip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex align-middle">
      <button
        type="button"
        aria-label="explain"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="ml-1.5 inline-flex h-4 w-4 shrink-0 items-center justify-center border-2 border-white/25 text-[10px] font-bold leading-none text-white/50 transition hover:translate-y-0.5 hover:border-white/70 hover:text-white/90"
      >
        i
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute z-30 bottom-full left-1/2 mb-2 w-72 -translate-x-1/2 border-2 border-white/70 bg-[#0c0e15] p-3 text-xs font-normal normal-case leading-relaxed tracking-normal text-white/70"
        >
          {text}
        </span>
      )}
    </span>
  );
}
