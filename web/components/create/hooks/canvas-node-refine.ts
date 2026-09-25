import type { Dispatch, SetStateAction } from "react";
import { api } from "@/lib/auth/auth-client";
import {
  addWorkflowNode, connectWorkflowNodes, getWorkflowNode,
  type WorkflowDocument, type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import type {
  CameraMove, ScriptNodeContentV2, ShotSize,
} from "@/lib/zhiying/workflow-types";
import { newSceneId, newShotId } from "@/lib/zhiying/script-storyboard";
import { getSpawnPosition } from "../canvas/canvas-utils";
import { NODE_REFINE_EVENT, REFINE_PARSE_SHOTLIST } from "../canvas/node-refine-actions";

/** G11「解析→分镜」后端契约（ShotListController）：媒体 URL → 结构化镜头列表。 */
export type ShotItemDTO = {
  index?: number;
  title?: string;
  shotSize?: string;
  cameraMove?: string;
  visual?: string;
  dialogue?: string;
  sfx?: string;
  durationSeconds?: number;
};

const SHOT_SIZES = new Set<string>(["ECU", "CU", "MCU", "MS", "WS", "EWS"]);
const CAMERA_MOVES = new Set<string>(["static", "pan", "tilt", "dolly-in", "dolly-out", "tracking", "crane", "handheld", "orbit"]);
/** 模型偶尔吐中文标签时的回退表（枚举为主约定，见后端 INSTRUCTION）。 */
const SIZE_TEXT: Record<string, ShotSize> = { 大特写: "ECU", 特写: "CU", 中近景: "MCU", 中景: "MS", 全景: "WS", 远景: "EWS" };
const MOVE_TEXT: Record<string, CameraMove> = { 固定: "static", 横摇: "pan", 纵摇: "tilt", 推镜: "dolly-in", 拉镜: "dolly-out", 跟拍: "tracking", 升降: "crane", 手持: "handheld", 环绕: "orbit" };

function parseShotSize(value?: string): ShotSize {
  const text = (value ?? "").trim();
  if (SHOT_SIZES.has(text)) return text as ShotSize;
  return SIZE_TEXT[text] ?? "MS";
}

function parseCameraMove(value?: string): CameraMove {
  const text = (value ?? "").trim();
  if (CAMERA_MOVES.has(text)) return text as CameraMove;
  return MOVE_TEXT[text] ?? "static";
}

/** 后端镜头列表 → ScriptNodeContentV2（单默认场；visual 为空的已在前端再过滤一道）。 */
export function shotItemsToScriptContent(items: ShotItemDTO[]): ScriptNodeContentV2 {
  const shots = items.filter((item) => typeof item.visual === "string" && item.visual.trim()).slice(0, 12)
    .map((item, i) => ({
      id: newShotId(),
      number: i + 1,
      shotSize: parseShotSize(item.shotSize),
      cameraAngle: "eye" as const,
      cameraMove: parseCameraMove(item.cameraMove),
      visual: item.visual!.trim(),
      dialogue: item.dialogue?.trim() ?? "",
      sfx: item.sfx?.trim() ?? "",
      durationSeconds: Math.max(1, Math.min(30, item.durationSeconds ?? 5)),
      characterRefs: [],
    }));
  return {
    kind: "script",
    scenes: [{ id: newSceneId(), heading: "解析分镜", synopsis: "", body: "", characterRefs: [], shots }],
  };
}

async function parseShotList(videoUrl: string): Promise<ShotItemDTO[]> {
  const result = await api<{ shots?: ShotItemDTO[] }>("/api/v1/composer/shot-list", {
    method: "POST",
    body: { url: videoUrl, kind: "video" },
  });
  return Array.isArray(result.shots) ? result.shots : [];
}

export function attachNodeRefineListener(args: {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setBanner: (message: string) => void;
}) {
  const onRefine = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: string; action?: string }>).detail;
    if (detail?.action !== REFINE_PARSE_SHOTLIST || !detail.nodeId) return;
    const source = getWorkflowNode(args.workflow, detail.nodeId as WorkflowNodeId);
    const videoUrl = source?.content?.kind === "video" ? source.content.videoUrl : undefined;
    if (!source || source.kind !== "video" || !videoUrl) {
      args.setBanner("该节点没有可解析的视频内容。");
      return;
    }
    void (async () => {
      args.setBanner(`正在解析「${source.title}」的镜头结构…`);
      try {
        const items = await parseShotList(videoUrl);
        const content = shotItemsToScriptContent(items);
        const shotCount = content.scenes[0]?.shots.length ?? 0;
        if (!shotCount) { args.setBanner("模型未返回可用分镜，未创建节点。"); return; }
        const ratio = source.content?.kind === "video" ? source.content.settings?.ratio : undefined;
        const aspectRatio = ratio === "16:9" || ratio === "9:16" || ratio === "1:1" || ratio === "4:3" || ratio === "3:4" ? ratio : undefined;
        const inserted = addWorkflowNode(args.workflow, "script", getSpawnPosition("script", source, args.workflow), {
          title: `${source.title} · 分镜`,
          status: "success",
          content: aspectRatio ? { ...content, aspectRatio } : content,
        });
        if (!inserted.nodeId) { args.setBanner("分镜节点创建失败。"); return; }
        // 视频 → 分镜：素材来源语义用 reference 边（脚本节点消费此视频解析而来）
        args.setWorkflow(connectWorkflowNodes(inserted.workflow, source.id, inserted.nodeId, "reference").workflow);
        args.setSelectedNodeId(inserted.nodeId);
        args.setBanner(`已解析 ${shotCount} 个镜头，生成分镜节点（原视频未动）。`);
      } catch (error) {
        args.setBanner("解析分镜失败：" + (error instanceof Error ? error.message : "请重试"));
      }
    })();
  };
  window.addEventListener(NODE_REFINE_EVENT, onRefine);
  return () => window.removeEventListener(NODE_REFINE_EVENT, onRefine);
}
