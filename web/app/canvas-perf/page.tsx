"use client";

import { useEffect, useState } from "react";
import { saveWorkflow } from "@/lib/zhiying/workflow-persistence";
import type { CanvasLaunchParams } from "@/lib/zhiying/launch-params";
import { CanvasWorkspace } from "@/components/create/canvas/canvas-workspace";
import { genThousandNodeWorkflow } from "@/components/create/canvas/canvas-perf-fixture";

/** 千节点性能压测页（dev-only，不进生产构建）：无鉴权，localStorage 预置
 *  genThousandNodeWorkflow() 夹具后直接挂 CanvasWorkspace。
 *  用法：npm run dev 后访问 /canvas-perf，DevTools 看 DOM 计数/滚动帧率。 */
const PERF_PROJECT_ID = "perf-fixture";

const PERF_LAUNCH: CanvasLaunchParams = {
  prompt: "",
  flow: null,
  model: "auto",
  ratio: "9:16",
  duration: "auto",
  projectId: PERF_PROJECT_ID,
  sessionId: null,
  hasPrompt: false,
  readOnly: false,
};

export default function CanvasPerfPage() {
  const [seeded, setSeeded] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    try { saveWorkflow(window.localStorage, genThousandNodeWorkflow()); } catch { /* 压测页无视写入失败 */ }
    setSeeded(true);
  }, []);
  if (!seeded || process.env.NODE_ENV === "production") {
    return <div className="grid h-dvh place-items-center text-sm">千节点压测页仅限开发环境（npm run dev 后访问 /canvas-perf）。</div>;
  }
  return <CanvasWorkspace launch={PERF_LAUNCH} />;
}
