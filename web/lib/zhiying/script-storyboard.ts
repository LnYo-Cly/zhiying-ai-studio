/**
 * 剧本/分镜 schema 纯函数：层级读写、旧数据兼容、场序/镜号维护、过期标记。
 * 单一事实源 = ScriptNodeContentV2；旧 { kind:"script"; shots } 读取时包默认场。
 */

import type { Dispatch, SetStateAction } from "react";
import type { SceneSection, ScriptNodeContentV2, StoryboardShot, WorkflowDocument, WorkflowNode, WorkflowNodeId } from "./workflow-types";

export const SHOT_SIZE_LABELS: Record<string, string> = {
  ECU: "大特写", CU: "特写", MCU: "中近景", MS: "中景", WS: "全景", EWS: "远景",
};
export const CAMERA_ANGLE_LABELS: Record<string, string> = {
  eye: "平视", low: "仰拍", high: "俯拍", dutch: "斜角", overhead: "顶拍",
};
export const CAMERA_MOVE_LABELS: Record<string, string> = {
  static: "固定", pan: "横摇", tilt: "纵摇", "dolly-in": "推镜", "dolly-out": "拉镜",
  tracking: "跟拍", crane: "升降", handheld: "手持", orbit: "环绕",
};
/** 运镜预设词汇表（Higgsfield 式具名电影感运镜）：点选即组合基础运镜 + prompt 运动段增强描述。 */
export const CAMERA_MOVE_PRESETS: { id: string; label: string; move: keyof typeof CAMERA_MOVE_LABELS; intensity: 1 | 2 | 3; promptFragment: string }[] = [
  { id: "crash-zoom", label: "急推", move: "dolly-in", intensity: 3, promptFragment: "crash zoom，极速逼近主体，冲击感强烈" },
  { id: "slow-push", label: "缓推", move: "dolly-in", intensity: 1, promptFragment: "缓慢平稳向主体推近，情绪渐强" },
  { id: "reveal-pull", label: "揭示拉镜", move: "dolly-out", intensity: 2, promptFragment: "从主体缓拉揭示环境全貌" },
  { id: "fpv-dive", label: "FPV 俯冲", move: "tracking", intensity: 3, promptFragment: "FPV 无人机视角高速穿越俯冲" },
  { id: "bullet-time", label: "子弹时间", move: "orbit", intensity: 3, promptFragment: "子弹时间环绕，时间冻结感旋转" },
  { id: "steady-track", label: "稳定跟拍", move: "tracking", intensity: 1, promptFragment: "斯坦尼康稳定跟拍主体移动" },
  { id: "doc-handheld", label: "纪实手持", move: "handheld", intensity: 2, promptFragment: "纪实感手持晃动，呼吸感镜头" },
  { id: "crane-rise", label: "升起", move: "crane", intensity: 2, promptFragment: "摇臂缓缓升起俯瞰全局" },
  { id: "whip-pan", label: "甩镜", move: "pan", intensity: 3, promptFragment: "快速甩镜转场，动感强烈" },
  { id: "locked-off", label: "锁机位", move: "static", intensity: 1, promptFragment: "固定机位锁死，舞台感构图" },
];

/** 运镜图形语言（卡片 chips 旁 10px 小箭头，Boords Frame 模式）。 */
export const CAMERA_MOVE_GLYPHS: Record<string, string> = {
  static: "·", pan: "↔", tilt: "↕", "dolly-in": "→◉", "dolly-out": "◉→",
  tracking: "⇉", crane: "↗", handheld: "≈", orbit: "↻",
};
/** 焦距档位（mm），「不设」= undefined */
export const FOCAL_LENGTH_OPTIONS = [18, 24, 28, 35, 50, 65, 85, 100, 135, 200, 600] as const;

export function newSceneId(): string {
  return `sc_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36)}`;
}
export function newShotId(): string {
  return `sh_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36)}`;
}

/** 读取：节点 content → V2（旧 shots 包默认场；无 content 空结构；旧 compositionRefNodeId 并入数组）。 */
export function readScriptContent(node: WorkflowNode): ScriptNodeContentV2 {
  const c = node.content;
  if (c && c.kind === "script" && "scenes" in c) {
    // G16 兼容：旧单选构图引用 → 数组（旧字段保留读取，不再写新值）
    const needsMigrate = c.scenes.some((s) => s.shots.some((sh) => !sh.compositionRefNodeIds?.length && sh.compositionRefNodeId));
    if (!needsMigrate) return c;
    return { ...c, scenes: c.scenes.map((scene) => ({ ...scene, shots: scene.shots.map((shot) => (
      shot.compositionRefNodeIds?.length || !shot.compositionRefNodeId ? shot : { ...shot, compositionRefNodeIds: [shot.compositionRefNodeId] }
    )) })) };
  }
  // 旧格式：平铺 shots → 单默认场（向后兼容）
  if (c && c.kind === "script" && "shots" in c && Array.isArray(c.shots) && c.shots.length) {
    return {
      kind: "script",
      scenes: [{
        id: newSceneId(),
        heading: "默认场",
        synopsis: "",
        body: "",
        characterRefs: [],
        shots: c.shots.map((legacy, i) => ({
          id: newShotId(),
          number: legacy.number || i + 1,
          shotSize: sizeFromText(legacy.shotType),
          cameraAngle: "eye",
          cameraMove: moveFromText(legacy.cameraMove),
          visual: legacy.visual,
          dialogue: legacy.dialogue,
          sfx: "",
          durationSeconds: legacy.duration || 5,
          characterRefs: [],
        })),
      }],
    };
  }
  return { kind: "script", scenes: [] };
}

function sizeFromText(text: string): SceneSection["shots"][number]["shotSize"] {
  const t = text ?? "";
  if (t.includes("特") && !t.includes("大")) return "CU" as const;
  if (t.includes("大特")) return "ECU" as const;
  if (t.includes("近")) return "MCU" as const;
  if (t.includes("全")) return "WS" as const;
  if (t.includes("远")) return "EWS" as const;
  return "MS" as const;
}

function moveFromText(text: string): SceneSection["shots"][number]["cameraMove"] {
  const t = text ?? "";
  if (t.includes("推")) return "dolly-in" as const;
  if (t.includes("拉")) return "dolly-out" as const;
  if (t.includes("摇") || t.includes("横")) return "pan" as const;
  if (t.includes("跟") || t.includes("移")) return "tracking" as const;
  if (t.includes("升") || t.includes("降") || t.includes("吊")) return "crane" as const;
  if (t.includes("手持")) return "handheld" as const;
  if (t.includes("环") || t.includes("旋")) return "orbit" as const;
  return "static" as const;
}

/** 场序重排后重编全局镜号（1..N 连续）。 */
export function renumberShots(scenes: SceneSection[]): SceneSection[] {
  let n = 0;
  return scenes.map((scene) => ({
    ...scene,
    shots: scene.shots.map((shot) => ({ ...shot, number: ++n })),
  }));
}

/** 解析场景头 "INT. 天台 - 夜" → { slug, location, time }。 */
export function parseHeading(heading: string): { interior: boolean | null; location: string; time: string } {
  const m = /^(INT\.|EXT\.|内|外|内外)?\s*(.+?)\s*[-—–]\s*(.+)$/.exec(heading.trim());
  if (!m) return { interior: null, location: heading.trim(), time: "" };
  const tag = m[1] ?? "";
  return { interior: /^(INT|内)/i.test(tag) ? true : /^(EXT|外)/i.test(tag) ? false : null, location: m[2].trim(), time: m[3].trim() };
}

/**
 * @ 引用点名（T3 Element Library 心智）：角色/场景/构图引用节点 → 「名称（组名）」列表，
 * 供 shotToImagePrompt 注入「画面参考：@林晚（角色）…」。labelOfNode 解析不到的引用跳过。
 */
export function shotReferencedNames(shot: StoryboardShot, scene: SceneSection | undefined, labelOfNode?: (nodeId: string) => string | undefined): string[] {
  if (!labelOfNode) return [];
  const compIds = shot.compositionRefNodeIds ?? (shot.compositionRefNodeId ? [shot.compositionRefNodeId] : []);
  return [
    ...shot.characterRefs.map((id) => labelOfNode(id)).filter(Boolean).map((label) => `${label}（角色）`),
    ...(scene?.locationRefAsReference && scene.locationRef && labelOfNode(scene.locationRef) ? [`${labelOfNode(scene.locationRef)!}（场景）`] : []),
    ...compIds.map((id) => labelOfNode(id)).filter(Boolean).map((label) => `${label}（构图）`),
  ];
}

/**
 * 图像 prompt v2：场景头 + 景别 + 焦距 + 机位 + 画面 + 光线 + 表演 + 台词「…」+ SFX（+ 参考点名/风格注明）。
 * opts.referencedNames 非空时注入点名式「画面参考：@林晚（角色）…保持一致性」（T3）；
 * 否则回落 opts.sceneRef/compositionRef 的泛化注明（名字解析不到时的兜底）。
 */
export function shotToImagePrompt(shot: StoryboardShot, scene?: SceneSection, opts?: { sceneRef?: boolean; compositionRef?: string | boolean; styleTitle?: string; referencedNames?: string[] }): string {
  const parts: string[] = [];
  if (scene) {
    const head = parseHeading(scene.heading);
    if (head.location) parts.push(head.location + (head.time ? `，${head.time}` : ""));
  }
  parts.push(SHOT_SIZE_LABELS[shot.shotSize] ?? "");
  if (shot.focalLength && shot.focalLength > 0) parts.push(`${shot.focalLength}mm`);
  parts.push(CAMERA_ANGLE_LABELS[shot.cameraAngle] ?? "");
  parts.push(shot.visual);
  if (shot.lighting?.trim()) parts.push(`光线：${shot.lighting.trim()}`);
  if (shot.performance?.trim()) parts.push(`表演：${shot.performance.trim()}`);
  if (shot.dialogue?.trim()) parts.push(`台词「${shot.dialogue.trim()}」`);
  if (shot.sfx?.trim()) parts.push(`SFX：${shot.sfx.trim()}`);
  if (opts?.referencedNames?.length) {
    parts.push(`画面参考：${opts.referencedNames.map((name) => `@${name}`).join("、")}，保持一致性`);
  } else {
    if (opts?.sceneRef) parts.push("场景背景参考所给参考图，保持同一地点的连续性");
    if (opts?.compositionRef) parts.push("构图与站位参考所给参考图，保持角色一致性");
  }
  // 风格一致性走 prompt 描述注入（风格 asset 不进 sourceAssetIds，避免图片参考污染主体）
  if (opts?.styleTitle) parts.push(`风格参考：${opts.styleTitle}`);
  return parts.filter(Boolean).join("，");
}

/** 视频 prompt v2：图像 prompt + 运镜指令（+ 场级 BGM）。 */
export function shotToVideoPrompt(shot: StoryboardShot, scene?: SceneSection, opts?: { sceneRef?: boolean; compositionRef?: string | boolean }): string {
  const base = shotToImagePrompt(shot, scene, opts);
  const tail: string[] = [];
  const move = CAMERA_MOVE_LABELS[shot.cameraMove] ?? "";
  if (move) tail.push(`运镜：${move}`);
  if (scene?.music?.trim()) tail.push(`BGM：${scene.music.trim()}`);
  return tail.length ? `${base}，${tail.join("，")}` : base;
}

/** 拆镜结果（AI 返回）→ V2 content（同场重拆时保留 id/引用/选中态字段）。 */
export function mergeBreakdown(prev: ScriptNodeContentV2, scenes: SceneSection[], opts?: { keepIds?: boolean }): ScriptNodeContentV2 {
  const prevById = new Map(prev.scenes.map((s) => [s.id, s]));
  const merged = scenes.map((scene) => {
    const old = opts?.keepIds ? [...prevById.values()].find((s) => s.heading === scene.heading) : undefined;
    return {
      ...scene,
      id: old?.id ?? newSceneId(),
      locationRef: old?.locationRef ?? scene.locationRef,
      locationRefAsReference: old?.locationRefAsReference,
      characterRefs: old?.characterRefs ?? scene.characterRefs ?? [],
      music: scene.music?.trim() ? scene.music : old?.music,
      stale: false,
      shots: scene.shots.map((shot, i) => {
        // ponytail: 同场重拆按位对应旧镜头（LLM 不输出 id，无法精确匹配）
        const oldShot = old?.shots[i];
        if (!oldShot) return { ...shot, promptOverride: undefined };
        return {
          ...shot,
          // 选中态/结果字段 LLM 不输出，永远保旧值；lastGenAssetIds 是历史事实也保旧
          compositionRefNodeIds: oldShot.compositionRefNodeIds,
          compositionRefNodeId: oldShot.compositionRefNodeId,
          firstFrameNodeId: oldShot.firstFrameNodeId,
          audioNodeId: oldShot.audioNodeId,
          lastGenAssetIds: oldShot.lastGenAssetIds,
          // visual 已变：旧的自定义提示词过期，重拆即清空
          promptOverride: undefined,
          focalLength: shot.focalLength && shot.focalLength > 0 ? shot.focalLength : oldShot.focalLength,
          // G18：同 music 规则——LLM 非空用新，否则保旧
          lighting: shot.lighting?.trim() ? shot.lighting : oldShot.lighting,
          performance: shot.performance?.trim() ? shot.performance : oldShot.performance,
        };
      }),
    };
  });
  return { kind: "script", screenplay: prev.screenplay, styleRefNodeId: prev.styleRefNodeId, scenes: renumberShots(merged) };
}

/**
 * Cast 自动匹配（Boords Cast 模式）：每镜 castNames 与画布 character/image 节点标题
 * 归一化（去空白）后精确 → 包含匹配；返回每镜命中的节点 id（同镜不去重，落地时 Set 去重）
 * 与未命中角色名（去空归一化去重，供自动建空 character 节点）。
 */
export function matchCastToNodes(
  scenes: SceneSection[],
  nodes: { id: string; title: string }[],
): { byShotId: Record<string, string[]>; unmatched: string[] } {
  const norm = (s: string) => s.replace(/\s+/g, "");
  const matchOne = (name: string): string | undefined => {
    const n = norm(name);
    if (!n) return undefined;
    const exact = nodes.find((x) => norm(x.title) === n);
    if (exact) return exact.id;
    // ponytail: 包含匹配取首个命中，同名歧义节点多了再上最长标题优先
    return nodes.find((x) => { const t = norm(x.title); return t.length > 0 && (t.includes(n) || n.includes(t)); })?.id;
  };
  const byShotId: Record<string, string[]> = {};
  const unmatched: string[] = [];
  const seenMiss = new Set<string>();
  for (const scene of scenes) {
    for (const shot of scene.shots) {
      for (const name of shot.castNames ?? []) {
        const key = norm(name);
        if (!key) continue; // 纯空白名丢弃（不匹配也不建节点）
        const hit = matchOne(name);
        if (hit) (byShotId[shot.id] ??= []).push(hit);
        else if (!seenMiss.has(key)) { seenMiss.add(key); unmatched.push(name); }
      }
    }
  }
  return { byShotId, unmatched };
}

// ---- 卡上编辑器写回通道：CustomEvent + attach*Listener（同 display-nodes 模式） ----

/** 卡上分镜表提交整块 V2 content 的事件；监听挂载见 attachScriptBoardListener。 */
export const SCRIPT_BOARD_EVENT = "zhiying:script-board-content";

export type ScriptBoardDetail = {
  nodeId: WorkflowNodeId;
  content: ScriptNodeContentV2;
};

/** 叶子组件提交内容修改的唯一入口。 */
export function dispatchScriptBoardContent(nodeId: WorkflowNodeId, content: ScriptNodeContentV2) {
  window.dispatchEvent(new CustomEvent<ScriptBoardDetail>(SCRIPT_BOARD_EVENT, {
    detail: { nodeId, content },
  }));
}

/** 纯 reducer：整块替换目标 script 节点的 content；非 script 节点原样返回。 */
export function applyScriptBoardContent(
  workflow: WorkflowDocument,
  nodeId: WorkflowNodeId,
  content: ScriptNodeContentV2,
): WorkflowDocument {
  const target = workflow.nodes.find((node) => node.id === nodeId);
  if (!target || target.kind !== "script") return workflow;
  return {
    ...workflow,
    updatedAt: new Date().toISOString(),
    nodes: workflow.nodes.map((node) => (node.id === nodeId ? { ...node, content } : node)),
  };
}

/**
 * 监听挂载（useCanvasEventListeners 里补一行调用）。
 * pushCanvasSnapshot 传入则先压撤销栈，保证卡上编辑可撤销。
 */
export function attachScriptBoardListener(args: {
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  pushCanvasSnapshot?: (label?: string) => void;
}) {
  const onContent = (event: Event) => {
    const detail = (event as CustomEvent<ScriptBoardDetail>).detail;
    if (!detail?.nodeId || detail.content?.kind !== "script") return;
    args.pushCanvasSnapshot?.();
    args.setWorkflow((current) => applyScriptBoardContent(current, detail.nodeId, detail.content));
  };
  window.addEventListener(SCRIPT_BOARD_EVENT, onContent);
  return () => window.removeEventListener(SCRIPT_BOARD_EVENT, onContent);
}

/** 进度统计（画布节点卡 + 抽屉底部总览共用）。validNodeIds 传入时只统计实际存在的首帧节点（dangling 不计）。 */
export function scriptProgress(content: ScriptNodeContentV2, validNodeIds?: ReadonlySet<string>): {
  total: number;
  withFirstFrame: number;
  generating: number;
  staleScenes: number;
} {
  let total = 0, withFirstFrame = 0, staleScenes = 0;
  const generating = 0; // ponytail: 单镜生成态不在 content 里，字段保留恒 0（读取方均为可选展示）
  for (const scene of content.scenes) {
    if (scene.stale) staleScenes += 1;
    for (const shot of scene.shots) {
      total += 1;
      if (shot.firstFrameNodeId && (!validNodeIds || validNodeIds.has(shot.firstFrameNodeId))) withFirstFrame += 1;
    }
  }
  return { total, withFirstFrame, generating, staleScenes };
}
