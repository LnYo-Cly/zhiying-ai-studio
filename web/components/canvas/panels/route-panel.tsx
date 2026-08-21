"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, CircleAlert, CircleCheck, Clapperboard, Route as RouteIcon } from "lucide-react";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import { validateRoute, type Route } from "@/lib/zhiying/route-editor";
import { RouteEditor } from "@/lib/zhiying/route-editor/components";

export interface RoutePanelProps {
  node: WorkflowNode;
  onRouteChange: (route: Route) => void;
  onOpenDirectorDesk: () => void;
}

export function RoutePanel({ node, onRouteChange, onOpenDirectorDesk }: RoutePanelProps) {
  const [route, setRoute] = useState<Route | undefined>(node.directorRoute);

  useEffect(() => {
    setRoute(node.directorRoute);
  }, [node.id, node.directorRoute]);

  const validation = route ? validateRoute(route) : null;
  const isValid = validation?.isValid ?? false;
  const statusLabel = route ? (isValid ? "验证通过" : "需要完善") : "尚未配置";

  function handleRouteChange(nextRoute: Route) {
    setRoute(nextRoute);
    onRouteChange(nextRoute);
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      <section
        className="rounded-md border border-line-soft bg-surface-deep p-3"
        aria-labelledby="route-panel-summary"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h4 id="route-panel-summary" className="text-xs font-semibold text-ink-soft">
              角色动线
            </h4>
            <p className="mt-1 text-[10px] text-ink-floor">
              {route
                ? `${route.points.length} 个路线点 · ${route.duration ?? 10} 秒 · ${route.interpolationType}`
                : "尚未保存路线"}
            </p>
          </div>
          <span
            className={`flex shrink-0 items-center gap-1 text-[11px] font-semibold ${
              route ? (isValid ? "text-[#4ac994]" : "text-[#ef9a9a]") : "text-ink-muted"
            }`}
            role="status"
            aria-live="polite"
          >
            {route ? (
              isValid ? <CircleCheck className="size-3" aria-hidden="true" /> : <CircleAlert className="size-3" aria-hidden="true" />
            ) : (
              <RouteIcon className="size-3" aria-hidden="true" />
            )}
            {statusLabel}
          </span>
        </div>

        {validation && (!validation.isValid || validation.warnings.length > 0) ? (
          <div
            className={`mt-3 rounded-md border px-2.5 py-2 text-[10px] ${
              validation.isValid
                ? "border-[#b58d4b]/60 bg-[#b58d4b]/10 text-[#e7c783]"
                : "border-[#ef5350]/60 bg-[#ef5350]/10 text-[#ef9a9a]"
            }`}
            role={validation.isValid ? "status" : "alert"}
          >
            <ul className="space-y-1">
              {validation.errors.map((message) => <li key={message}>{message}</li>)}
              {validation.warnings.map((message) => <li key={message}>{message}</li>)}
            </ul>
          </div>
        ) : null}
      </section>

      {route ? (
        <RouteEditor
          key={`${node.id}:${route.id}`}
          characterId={route.characterId}
          initialRoute={route}
          onRouteChange={handleRouteChange}
        />
      ) : null}

      <button
        type="button"
        className="flex w-full items-center justify-center gap-2 rounded-md bg-primary px-3 py-2 text-xs font-bold text-primary-foreground transition hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong"
        onClick={onOpenDirectorDesk}
      >
        <Clapperboard className="size-4" aria-hidden="true" />
        打开 3D 导演台
        <ArrowUpRight className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
