"use client";

import { CheckCircle2Icon, CircleIcon } from "lucide-react";
import type { EpisodePlanStep } from "@/lib/zhiying/opening-plan-prompt";

/** Host-derived episode phase strip: one line above the composer, hidden when null. */
export function EpisodePlanStrip({ steps }: { steps: EpisodePlanStep[] | null | undefined }) {
  if (!steps || steps.length === 0) return null;
  return (
    <div
      data-episode-plan-strip
      className="flex shrink-0 items-center gap-3 overflow-x-auto border-t border-line-soft bg-surface-input px-4 py-1.5"
      role="status"
      aria-label="本集进度"
    >
      {steps.map((step, index) => (
        <span key={step.ref} className="flex shrink-0 items-center gap-1.5">
          {index > 0 ? <span className="mr-1.5 text-line-soft">/</span> : null}
          {step.status === "done" ? (
            <CheckCircle2Icon className="size-3.5 text-green-600" />
          ) : step.status === "active" ? (
            <CircleIcon className="size-3.5 animate-pulse text-blue-600" />
          ) : (
            <CircleIcon className="size-3.5 text-muted-foreground" />
          )}
          <span
            className={`text-[11px] font-medium ${step.status === "done" ? "text-muted-foreground" : step.status === "active" ? "text-ink" : "text-ink-faint"}`}
          >
            {step.title}
          </span>
        </span>
      ))}
    </div>
  );
}
