"use client";
import { useEffect, useRef } from "react";

/** On a phone the course opens below the shelf, out of sight: bring it into view. */
export function ScrollHere() {
  const at = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (window.matchMedia("(max-width: 959px)").matches && !window.location.hash) at.current?.parentElement?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);
  return <span ref={at} hidden />;
}
