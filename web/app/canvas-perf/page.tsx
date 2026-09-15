"use client";

import { useEffect, useState } from "react";
import type { CanvasLaunchParams } from "@/lib/zhiying/launch-params";
import { CanvasWorkspace } from "@/components/create/canvas/canvas-workspace";
import { genThousandNodeWorkflow } from "@/components/create/canvas/canvas-perf-fixture";

/** 千节点性能压测页（dev-only，不进生产构建）：无鉴权，默认挂内存夹具
 *  （不经 localStorage/远端——千节点 JSON ~1.7MB 有配额风险，perf-fixture
 *  项目在后端不存在，远端 fetch 只会让加载层卡住）。
 *  用法：npm run dev 后访问 /canvas-perf（本地夹具）或 /canvas-perf?projectId=xx
 *  （真实项目：连协作 WS + PUT 全链，P1-5 千节点+双端 op 帧率验收）。 */
const PERF_PROJECT_ID = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("projectId") || "perf-fixture";

export default function CanvasPerfPage() {
  // 夹具文档只生成一次，经 launch.localFixture 直进画布种子；?projectId= 真实项目模式不生成。
  const [fixture] = useState(() => (PERF_PROJECT_ID === "perf-fixture" ? genThousandNodeWorkflow() : null));
  // 两段挂载：SSR 只出占位，工作区（含千节点 DOM）留给客户端，避免服务端整树渲染。
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || process.env.NODE_ENV === "production") {
    return <div className="grid h-dvh place-items-center text-sm">千节点压测页仅限开发环境（npm run dev 后访问 /canvas-perf）。</div>;
  }
  const launch: CanvasLaunchParams = {
    prompt: "",
    flow: null,
    model: "auto",
    ratio: "9:16",
    duration: "auto",
    projectId: PERF_PROJECT_ID,
    sessionId: null,
    hasPrompt: false,
    readOnly: false,
    share: null,
    localFixture: fixture,
  };
  return <CanvasWorkspace launch={launch} />;
}
