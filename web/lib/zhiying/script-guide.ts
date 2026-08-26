import type { ScriptNodeContentV2, WorkflowNode } from "./workflow-types";
import { scriptProgress } from "./script-storyboard";

/**
 * 创作引导状态机（script 面板顶部引导条数据源）：
 * 六步实时状态由 content 推导——用户永远知道做到哪、缺什么、下一步是什么。
 * 纯函数：panel 侧传入节点引用解析结果（哪些引用缺图）。
 */

export type GuideStepKey = "screenplay" | "assets" | "prompts" | "frames" | "av" | "film";

export type GuideStep = {
  key: GuideStepKey;
  label: string;
  /** done 完成 / active 当前建议动作 / todo 未解锁（可看不可点或弱化） */
  status: "done" | "active" | "todo";
  /** 状态摘要（引导条 hover/副文案，如「3 镜缺首帧」） */
  hint: string;
  /** 点击跳转目标 Tab */
  tab: "screenplay" | "shots" | "film";
};

export type GuideRefsStatus = {
  /** 引用节点中缺图（无 url/asset）的数量 */
  missingAssets: number;
  /** 全部引用清单（资产准备面板用）：{ nodeId, label, kind, hasImage } */
  requiredAssets: { nodeId: string; label: string; kind: "character" | "scene" | "style" | "composition"; hasImage: boolean }[];
};

export function computeGuideState(content: ScriptNodeContentV2, refs: GuideRefsStatus): GuideStep[] {
  const shots = content.scenes.flatMap((s) => s.shots);
  const progress = scriptProgress(content);
  const hasScreenplay = content.scenes.some((s) => s.body.trim() || s.shots.length > 0);
  const hasShots = shots.length > 0;
  const allVisual = hasShots && shots.every((s) => s.visual.trim().length > 0);
  const allPrompts = hasShots && shots.every((s) => Boolean(s.promptOverride?.trim()));
  const framesDone = hasShots && progress.withFirstFrame === progress.total;
  const hasDialogue = shots.some((s) => s.dialogue.trim());
  const voicedShots = shots.filter((s) => s.audioNodeId).length;
  const dialogueShots = shots.filter((s) => s.dialogue.trim()).length;
  const avDone = hasShots && (!hasDialogue || voicedShots === dialogueShots); // 首帧可选：文生视频路径下不阻 av

  // 首个非 done 步骤为 active（当前建议）；其后 todo
  const steps: Omit<GuideStep, "status">[] = [
    {
      key: "screenplay", label: "剧本", tab: "screenplay",
      hint: hasScreenplay ? `${content.scenes.length} 场就绪` : "粘贴剧本或一句话梗概开始",
    },
    {
      key: "assets", label: "资产", tab: "shots",
      hint: refs.missingAssets > 0 ? `${refs.missingAssets} 个引用资产缺图` : hasScreenplay ? "角色/场景就绪" : "先完成剧本",
    },
    {
      key: "prompts", label: "提示词", tab: "shots",
      hint: !hasShots ? "先拆出镜头" : allPrompts ? "已全部自定义" : allVisual ? "建议 AI 合成完整提示词" : `${shots.length} 镜待拆`,
    },
    {
      key: "frames", label: "画面", tab: "shots",
      hint: !hasShots ? "先拆出镜头" : framesDone ? `首帧 ${progress.total}/${progress.total}` : progress.withFirstFrame > 0 ? `首帧 ${progress.withFirstFrame}/${progress.total}（可选）` : "可选：生成首帧或直接文生视频",
    },
    {
      key: "av", label: "配音/视频", tab: "shots",
      hint: !hasShots ? "先拆出镜头" : hasDialogue ? `配音 ${voicedShots}/${dialogueShots}；视频可文生/首帧/多参考` : "视频可文生/首帧/首尾帧/多参考/参考视频",
    },
    {
      key: "film", label: "成片", tab: "film",
      hint: avDone ? "可预览与合成导出" : "完成配音/视频后成片",
    },
  ];

  let activated = false;
  return steps.map((step) => {
    const done = isStepDone(step.key, { hasScreenplay, refs, hasShots, allVisual, allPrompts, framesDone, avDone });
    const status: GuideStep["status"] = done ? "done" : activated ? "todo" : (activated = true, "active");
    return { ...step, status };
  });
}

function isStepDone(key: GuideStepKey, s: {
  hasScreenplay: boolean; refs: GuideRefsStatus; hasShots: boolean; allVisual: boolean;
  allPrompts: boolean; framesDone: boolean; avDone: boolean;
}): boolean {
  switch (key) {
    case "screenplay": return s.hasScreenplay;
    case "assets": return s.hasScreenplay && s.refs.missingAssets === 0;
    case "prompts": return s.hasShots && (s.allPrompts || s.allVisual);
    case "frames": return s.hasShots && (s.framesDone || s.allVisual); // 首帧是可选路径：拆镜完成即可文生视频
    case "av": return s.avDone;
    case "film": return false; // 成片导出后引导条使命完成，恒非 done（导出态在成片 Tab 内表达）
  }
}

/** 从画布节点解析全片引用需求（引导条/资产准备面板共用）。 */
export function collectGuideRefs(content: ScriptNodeContentV2, nodeTitle: (id: string) => string | undefined, nodeHasImage: (id: string) => boolean): GuideRefsStatus {
  const map = new Map<string, GuideRefsStatus["requiredAssets"][number]>();
  for (const scene of content.scenes) {
    if (scene.locationRef) map.set(scene.locationRef, { nodeId: scene.locationRef, label: nodeTitle(scene.locationRef) ?? "场景", kind: "scene", hasImage: nodeHasImage(scene.locationRef) });
    for (const shot of scene.shots) {
      for (const id of shot.characterRefs) {
        if (!map.has(id)) map.set(id, { nodeId: id, label: nodeTitle(id) ?? "角色", kind: "character", hasImage: nodeHasImage(id) });
      }
      // A3 口径统一：构图引用也计入（多选字段优先，回落旧单值）
      const comps = shot.compositionRefNodeIds ?? (shot.compositionRefNodeId ? [shot.compositionRefNodeId] : []);
      for (const id of comps) {
        if (!map.has(id)) map.set(id, { nodeId: id, label: nodeTitle(id) ?? "构图", kind: "composition", hasImage: nodeHasImage(id) });
      }
    }
  }
  if (content.styleRefNodeId) map.set(content.styleRefNodeId, { nodeId: content.styleRefNodeId, label: nodeTitle(content.styleRefNodeId) ?? "风格", kind: "style", hasImage: nodeHasImage(content.styleRefNodeId) });
  const requiredAssets = [...map.values()];
  return { requiredAssets, missingAssets: requiredAssets.filter((a) => !a.hasImage).length };
}

/** 空态三入口引导是否显示（无任何场与镜时）。 */
export function isBlankScript(content: ScriptNodeContentV2, _nodes: WorkflowNode[]): boolean {
  return content.scenes.length === 0;
}
