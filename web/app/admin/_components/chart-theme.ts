"use client";

import { useEffect, useState } from "react";

// recharts needs concrete colors — CSS vars don't resolve inside SVG fill/stroke attributes.
export function useChartColors() {
  const [colors, setColors] = useState({ fg: "currentColor", muted: "currentColor", grid: "currentColor" });
  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    setColors({
      fg: style.getPropertyValue("--foreground").trim() || "currentColor",
      muted: style.getPropertyValue("--muted-foreground").trim() || "currentColor",
      grid: style.getPropertyValue("--border").trim() || "currentColor",
    });
  }, []);
  return colors;
}
