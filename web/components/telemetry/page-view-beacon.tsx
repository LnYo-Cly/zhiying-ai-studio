"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { reportPageView } from "@/lib/zhiying/telemetry-beacon";

/**
 * 公开路由匿名 PV 上报（挂在根 layout）：路径变化时报一次，
 * 同一路径重复渲染不重复发；只是副作用，不渲染任何 UI。
 */
export function PageViewBeacon() {
  const pathname = usePathname();
  const reportedPathRef = useRef<string | null>(null);

  useEffect(() => {
    if (reportedPathRef.current === pathname) return;
    reportedPathRef.current = pathname;
    void reportPageView(pathname);
  }, [pathname]);

  return null;
}
