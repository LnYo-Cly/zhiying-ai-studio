"use client";

import { useRef, useState } from "react";
import type { WorkflowDocument } from "@/lib/zhiying/workflow-model";
import { extractLastFrame, uploadFrameAsset } from "@/lib/zhiying/video-frame";
import { awaitSubmission, buildShotSpawnInput } from "@/components/canvas/script/use-script-generate";
import { buildStyleContext } from "@/lib/zhiying/script-compose-prompts";
import type { ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import type { SceneSection, StoryboardShot } from "@/lib/zhiying/workflow-types";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";
import { dispatchScriptSpawn } from "./canvas-script-spawn";

/**
 * 分镜批量队列（workspace 层挂载，关抽屉继续）：
 * image 并发 2 / video 并发 1，逐镜提交后 awaitSubmission 等终态再放行；
 * 失败跳过（卡片标错可重试），cancel 清队列不打断进行中。
 * 承接上镜：video 任务开始前若 match-cut 且上一镜有终态视频 → 截尾帧为首帧参考。
 */

export type ShotQueueTask = { scriptNodeId: string; sceneId: string; shotId: string; kind: "image" | "video" | "audio"; draft?: boolean };
export type ShotQueueSnapshot = { pending: string[]; running: string[]; failed: string[] };
/** 镜头卡视角的队列态（排队位次/进行中/失败）。 */
export type ShotQueueStatus = { phase: "queued"; position: number } | { phase: "running" } | { phase: "failed" };
export type ShotQueueControls = { snapshot: ShotQueueSnapshot; enqueue: (tasks: ShotQueueTask[]) => void; cancel: () => void; retry: (shotId: string) => void };

type EngineTask = ShotQueueTask & { state: "queued" | "running" | "done" | "failed" };

/** 纯队列引擎（并发上限/顺序推进/失败跳过/取消重试），run 注入即可单测。 */
export function createShotQueue(run: (task: ShotQueueTask) => Promise<void>, opts?: {
  maxImage?: number; maxVideo?: number; onChange?: (snapshot: ShotQueueSnapshot) => void;
}) {
  const maxImage = opts?.maxImage ?? 2;
  const maxVideo = opts?.maxVideo ?? 1;
  let tasks: EngineTask[] = [];
  const snapshot = (): ShotQueueSnapshot => ({
    pending: tasks.filter((t) => t.state === "queued").map((t) => t.shotId),
    running: tasks.filter((t) => t.state === "running").map((t) => t.shotId),
    failed: tasks.filter((t) => t.state === "failed").map((t) => t.shotId),
  });
  const emit = () => opts?.onChange?.(snapshot());
  const pump = () => {
    for (;;) {
      const running = tasks.filter((t) => t.state === "running");
      // audio 便宜且同族：与 image 共享并发上限
      const imageSlots = maxImage - running.filter((t) => t.kind === "image" || t.kind === "audio").length;
      const videoSlots = maxVideo - running.filter((t) => t.kind === "video").length;
      const next = tasks.find((t) => t.state === "queued" && (t.kind === "video" ? videoSlots > 0 : imageSlots > 0));
      if (!next) break;
      next.state = "running";
      void run(next).then(
        () => { next.state = "done"; settle(); },
        () => { next.state = "failed"; settle(); },
      );
    }
    emit();
  };
  const settle = () => {
    tasks = tasks.filter((t) => t.state !== "done");
    pump();
  };
  return {
    enqueue(list: ShotQueueTask[]) {
      if (!list.length) return;
      const active = new Set(tasks.filter((t) => t.state === "queued" || t.state === "running").map((t) => t.shotId));
      tasks = [
        // 重新入队的失败镜清掉旧失败标记；已排队/进行中的同镜不重复入队
        ...tasks.filter((t) => t.state !== "failed" || !list.some((i) => i.shotId === t.shotId)),
        ...list.filter((i) => !active.has(i.shotId)).map((t) => ({ ...t, state: "queued" as const })),
      ];
      pump();
    },
    cancel() {
      tasks = tasks.filter((t) => t.state === "running");
      emit();
    },
    retry(shotId: string) {
      const t = tasks.find((x) => x.shotId === shotId && x.state === "failed");
      if (!t) return;
      t.state = "queued";
      pump();
    },
    snapshot,
  };
}

type RunDeps = {
  /** 终态轮询（默认 awaitSubmission）；测试注入。 */
  awaitTerminal?: (submissionId: string) => Promise<ComposerSubmission>;
  /** 提交（默认 dispatchScriptSpawn）；测试注入。 */
  dispatch?: typeof dispatchScriptSpawn;
};

function assetIdOf(workflow: WorkflowDocument, nodeId: string): string | undefined {
  const n = workflow.nodes.find((item) => item.id === nodeId);
  return n?.content?.kind === "image" ? n.content.assetIds?.[0] : undefined;
}

function findShot(workflow: WorkflowDocument, scriptNodeId: string, shotId: string): { scene?: SceneSection; shot?: StoryboardShot; scenes?: SceneSection[]; styleRefNodeId?: string } {
  const node = workflow.nodes.find((n) => n.id === scriptNodeId);
  const content = node?.content;
  if (!content || content.kind !== "script" || !("scenes" in content)) return {};
  for (const scene of content.scenes) {
    const shot = scene.shots.find((s) => s.id === shotId);
    if (shot) return { scene, shot, scenes: content.scenes, styleRefNodeId: content.styleRefNodeId };
  }
  return { scenes: content.scenes, styleRefNodeId: content.styleRefNodeId };
}

/** 上一镜终态视频 URL（result 边 note 含 shotId 的 video 节点）。 */
function prevShotVideoUrl(workflow: WorkflowDocument, scriptNodeId: string, shotId: string): string | undefined {
  const nodeIds = workflow.edges
    .filter((e) => e.source.nodeId === scriptNodeId && e.kind === "result" && (e.note ?? "").includes(shotId))
    .map((e) => e.target.nodeId);
  return workflow.nodes
    .filter((n) => nodeIds.includes(n.id) && n.kind === "video" && n.status === "success")
    .map((n) => (n.content?.kind === "video" ? n.content.videoUrl : undefined))
    .find(Boolean);
}

/** 承接上镜：match-cut 时截上一镜尾帧上传为首帧资产；任何失败降级 undefined（不阻塞）。 */
async function continuityFirstFrameAsset(workflow: WorkflowDocument, scriptNodeId: string, shot: StoryboardShot): Promise<string | undefined> {
  if (shot.continuityFromPrev !== "match-cut") return undefined;
  const { scenes } = findShot(workflow, scriptNodeId, shot.id);
  const prev = scenes?.flatMap((s) => s.shots).find((s) => s.number === shot.number - 1);
  if (!prev) return undefined;
  const projectId = workflow.projectId && workflow.projectId !== "local-canvas" ? workflow.projectId : null;
  const videoUrl = prevShotVideoUrl(workflow, scriptNodeId, prev.id);
  if (!projectId || !videoUrl) return undefined;
  try {
    return await uploadFrameAsset(projectId, await extractLastFrame(videoUrl), `承接-${shot.number}.png`);
  } catch {
    return undefined; // ponytail: 截帧/上传失败降级本镜 firstFrameNodeId，不阻塞队列
  }
}

async function runQueueTask(
  workflowRef: { current: WorkflowDocument },
  task: ShotQueueTask,
  setBanner: (message: string) => void,
  worldbookStyle?: string,
  deps?: RunDeps,
) {
  const wf = workflowRef.current;
  const { scene, shot, styleRefNodeId } = findShot(wf, task.scriptNodeId, task.shotId);
  if (!scene || !shot) throw new Error("镜头不存在或已删除");
  const firstFrameAssetId = task.kind === "video" ? await continuityFirstFrameAsset(wf, task.scriptNodeId, shot) : undefined;
  // 与 panel 的 styleLabel 同源：风格节点标题 + 世界书 style/tone（buildStyleContext 拼接）
  const styleTitle = buildStyleContext(
    { styleRefNodeId },
    worldbookStyle,
    styleRefNodeId ? wf.nodes.find((n) => n.id === styleRefNodeId)?.title : undefined,
  ) || undefined;
  const input = buildShotSpawnInput(shot, scene, { kind: task.kind, assetIdOfNode: (id) => assetIdOf(wf, id), firstFrameAssetId, styleTitle });
  const spawned = await (deps?.dispatch ?? dispatchScriptSpawn)(task.scriptNodeId, {
    ...input,
    draft: task.kind === "video" && task.draft ? true : undefined,
    clientRequestId: `queue_${task.kind}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now()}`,
    shotId: task.shotId,
    sceneId: task.sceneId,
  });
  if (!spawned.nodeId) throw new Error("生成提交失败");
  if (!spawned.submissionId) return; // 已提交但无回执：交给 workspace poller
  const final = await (deps?.awaitTerminal ?? awaitSubmission)(spawned.submissionId);
  if (final.status === "failed" || final.status === "cancelled") throw new Error(final.error?.message ?? "生成失败");
  setBanner(`镜头 #${shot.number} ${task.kind === "image" ? "画面" : task.kind === "video" ? "视频" : "配音"}生成完成。`);
}

export function useShotQueue({ workflow, worldbook, setBanner }: { workflow: WorkflowDocument; worldbook?: WorldbookDocument; setBanner: (message: string) => void }): ShotQueueControls {
  const [snapshot, setSnapshot] = useState<ShotQueueSnapshot>({ pending: [], running: [], failed: [] });
  const workflowRef = useRef(workflow);
  workflowRef.current = workflow;
  const styleRef = useRef<string | undefined>(undefined);
  styleRef.current = worldbook ? [worldbook.style, worldbook.tone].filter(Boolean).join("；") || undefined : undefined;
  const engineRef = useRef<ReturnType<typeof createShotQueue> | null>(null);
  if (!engineRef.current) {
    // ponytail: 单引擎实例跨 render 存活；setBanner 为 setState setter 视为稳定
    engineRef.current = createShotQueue((task) => runQueueTask(workflowRef, task, setBanner, styleRef.current), { onChange: setSnapshot });
  }
  const engine = engineRef.current;
  return { snapshot, enqueue: (tasks) => engine.enqueue(tasks), cancel: () => engine.cancel(), retry: (shotId) => engine.retry(shotId) };
}
