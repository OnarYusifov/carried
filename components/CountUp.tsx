"use client";

import anime from "animejs";
import { useEffect, useRef } from "react";

export default function CountUp({
  value,
  decimals = 0,
  prefix = "",
  suffix = "",
  duration = 1500,
  delay = 0,
  className = "",
}: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (ref.current) ref.current.textContent = prefix + value.toFixed(decimals) + suffix;
      return;
    }
    const obj = { v: 0 };
    const inst = anime({
      targets: obj,
      v: value,
      easing: "easeOutExpo",
      duration,
      delay,
      update: () => {
        if (ref.current) ref.current.textContent = prefix + obj.v.toFixed(decimals) + suffix;
      },
    });
    return () => inst.pause();
  }, [value, decimals, prefix, suffix, duration, delay]);

  return (
    <span ref={ref} className={className}>
      {prefix}
      {(0).toFixed(decimals)}
      {suffix}
    </span>
  );
}
