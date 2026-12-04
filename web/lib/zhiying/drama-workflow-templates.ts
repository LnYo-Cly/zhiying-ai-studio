import {
  WORKFLOW_SCHEMA_VERSION,
  buildEdge,
  createNodeFromTemplate,
  createStableWorkflowId,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "./workflow-model";
import { createDefaultWorldbook, type WorldbookDocument } from "./worldbook-model";

export type DramaTemplateId = "comic-drama" | "dialogue-scene" | "commercial-spot";

export interface DramaWorkflowTemplateMeta {
  id: DramaTemplateId;
  flow: `drama:${DramaTemplateId}`;
  label: string;
  tag: string;
  description: string;
}

/** 面向漫剧 / 短剧 / 商业分镜的开箱即用节点工作流模板目录（模型中立，无写死厂商）。 */
export const DRAMA_WORKFLOW_TEMPLATES: readonly DramaWorkflowTemplateMeta[] = [
  {
    id: "comic-drama",
    flow: "drama:comic-drama",
    label: "漫剧角色一致 · 双镜试拍",
    tag: "漫剧",
    description: "角色三视图 + 主场景锁定视觉锚点 → 分镜 → 首帧与 480P 草稿双镜连拍",
  },
  {
    id: "dialogue-scene",
    flow: "drama:dialogue-scene",
    label: "短剧双人对白 · 声画同轨",
    tag: "短剧",
    description: "双角色卡 + 场景卡 → 对白分镜板 → 主画面与角色配音并行产出",
  },
  {
    id: "commercial-spot",
    flow: "drama:commercial-spot",
    label: "商业广告 · 多机位成片链",
    tag: "商业广告",
    description: "产品视觉定位 → 主图定妆 → 特写与场景双机位 → 视频合成与剪辑",
  },
];

const TEMPLATE_TIMESTAMP = "2026-12-04T00:00:00.000Z";

function link(seed: string, source: WorkflowNodeId, target: WorkflowNodeId, label: string, note: string) {
  return buildEdge(
    source,
    target,
    "reference",
    label,
    note,
    createStableWorkflowId("edge", seed, `${source}->${target}`),
  );
}

function buildComicDrama(projectId?: string): WorkflowDocument {
  const seed = "drama-template|comic-drama";
  const turnaround = createNodeFromTemplate("image", { x: 140, y: 80 }, {
    title: "角色三视图定妆",
    summary: "正面/侧面/背面三视图，作为全剧主角视觉锚点",
    tags: ["角色锚点", "漫剧"],
    content: { kind: "image", prompt: "二次元国漫赛博女主林晚，黑短发微卷，深青机能风衣，正面侧面背面三视图设定稿，干净浅灰底，线条利落统一光源", ratio: "16:9", resolution: "1k", count: 1 },
  }, createStableWorkflowId("node", seed, "turnaround"));
  const sceneKey = createNodeFromTemplate("image", { x: 140, y: 420 }, {
    title: "主场景定调 · 雨夜天台",
    summary: "锁定赛博雨夜冷青霓虹光影氛围",
    tags: ["场景锚点", "漫剧"],
    content: { kind: "image", prompt: "赛博朋克雨夜都市高楼天台，蓝青与珊瑚红霓虹倒映积水，空气雾气感，国漫电影厚涂美术风格，宽银幕构图", ratio: "16:9", resolution: "1k", count: 1 },
  }, createStableWorkflowId("node", seed, "scene-key"));
  const scriptNode = createNodeFromTemplate("script", { x: 520, y: 240 }, {
    title: "漫剧分镜剧本 · 第 1 集",
    summary: "已预填 2 镜开场示范，可直接拆镜或保真导入表格",
    content: {
      kind: "script",
      aspectRatio: "16:9",
      scenes: [{
        id: "sc_comic_1",
        heading: "外 · 赛博雨夜天台 · 夜",
        synopsis: "主角林晚在赛博雨夜天台做最后决断。",
        body: "林晚站在天台边缘凝视霓虹雨幕，风衣猎猎作响。",
        characterRefs: [turnaround.id],
        shots: [
          { id: "sh_comic_1", number: 1, shotSize: "WS", cameraAngle: "eye", cameraMove: "dolly-in", visual: "雨夜天台全景缓慢推进，林晚背影立于积水霓虹倒影中", dialogue: "今晚必须做个了断。", sfx: "雨声与远方霓虹电流声", durationSeconds: 5, characterRefs: [turnaround.id] },
          { id: "sh_comic_2", number: 2, shotSize: "CU", cameraAngle: "low", cameraMove: "static", visual: "林晚侧颜特写，雨滴沿风衣领口滑落，眼神锐利坚定", dialogue: "", sfx: "低沉电子鼓点", durationSeconds: 4, characterRefs: [turnaround.id], continuityFromPrev: "match-cut" },
        ],
      }],
    },
  }, createStableWorkflowId("node", seed, "script"));
  const shot1Frame = createNodeFromTemplate("image", { x: 900, y: 120 }, {
    title: "镜头 #1 首帧参考",
    summary: "承接主角三视图与雨夜天台场景锚点",
    content: { kind: "image", prompt: "电影全景，林晚站在赛博雨夜天台边缘，风衣随风摆动，脚下积水倒映冷青霓虹，电影浅景深", ratio: "16:9", resolution: "1k", count: 1 },
  }, createStableWorkflowId("node", seed, "shot1-frame"));
  const shot1Draft = createNodeFromTemplate("video", { x: 1260, y: 120 }, {
    title: "镜头 #1 草稿试拍",
    summary: "先以 480P 低耗试拍验证推镜节奏，满意后一键升正片",
    config: { draftMode: true },
    content: { kind: "video", prompt: "镜头缓慢向前推进，细雨飘落，风衣衣角自然摆动，天台积水泛起霓虹涟漪", draft: true, finalQuality: "1080p", generationType: "first-frame", settings: { ratio: "16:9", quality: "480p", durationSeconds: 5, generateAudio: true, count: 1 } },
  }, createStableWorkflowId("node", seed, "shot1-video"));
  const shot2Draft = createNodeFromTemplate("video", { x: 1260, y: 440 }, {
    title: "镜头 #2 承接试拍",
    summary: "承接上镜角色状态，低耗试拍特写转场",
    config: { draftMode: true },
    content: { kind: "video", prompt: "仰拍特写，雨滴滑过冷峻侧脸，主角微微侧头看向镜头，霓虹冷光在瞳孔闪烁", draft: true, finalQuality: "1080p", generationType: "first-frame", settings: { ratio: "16:9", quality: "480p", durationSeconds: 4, generateAudio: true, count: 1 } },
  }, createStableWorkflowId("node", seed, "shot2-video"));

  const nodes: WorkflowNode[] = [turnaround, sceneKey, scriptNode, shot1Frame, shot1Draft, shot2Draft];
  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    projectId: projectId ?? createStableWorkflowId("workflow", seed),
    title: "漫剧角色一致 · 双镜试拍",
    prompt: "漫剧角色一致双镜试拍工作流",
    updatedAt: TEMPLATE_TIMESTAMP,
    nodes,
    edges: [
      link(seed, turnaround.id, scriptNode.id, "角色锚点", "三视图角色绑定"),
      link(seed, sceneKey.id, scriptNode.id, "场景锚点", "雨夜天台主场景"),
      link(seed, turnaround.id, shot1Frame.id, "参考", "锁定角色外观"),
      link(seed, sceneKey.id, shot1Frame.id, "参考", "锁定场景光影"),
      link(seed, shot1Frame.id, shot1Draft.id, "首帧", "图生视频草稿试拍"),
      link(seed, turnaround.id, shot2Draft.id, "角色参考", "跨镜角色一致"),
    ],
  };
}

function buildDialogueScene(projectId?: string): WorkflowDocument {
  const seed = "drama-template|dialogue-scene";
  const charA = createNodeFromTemplate("character", { x: 140, y: 80 }, {
    title: "角色 A · 调查员",
    summary: "冷静克制的都市悬疑主角，负责主导追问",
    tags: ["主角", "对白"],
  }, createStableWorkflowId("node", seed, "char-a"));
  const charB = createNodeFromTemplate("character", { x: 140, y: 310 }, {
    title: "角色 B · 线人",
    summary: "神色紧张的旧识线人，掌握关键线索",
    tags: ["配角", "对白"],
  }, createStableWorkflowId("node", seed, "char-b"));
  const scene = createNodeFromTemplate("scene", { x: 140, y: 540 }, {
    title: "场景 · 深夜茶餐厅",
    summary: "暖黄吊灯与冷雨窗景形成明暗对峙氛围",
    tags: ["室内", "夜景"],
  }, createStableWorkflowId("node", seed, "scene"));
  const script = createNodeFromTemplate("script", { x: 520, y: 260 }, {
    title: "双人对白分镜板",
    summary: "含双人正反打镜头，可在资产准备页批量配声线",
    content: {
      kind: "script",
      aspectRatio: "16:9",
      scenes: [{
        id: "sc_dlg_1",
        heading: "内 · 深夜茶餐厅卡座 · 夜",
        synopsis: "调查员与线人在深夜茶餐厅隔桌试探对峙。",
        body: "雨点拍打玻璃窗，两人在昏暗卡座隔桌对峙。",
        characterRefs: [charA.id, charB.id],
        shots: [
          { id: "sh_dlg_1", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static", visual: "过肩中景，调查员推过一张旧照片，神情沉静", dialogue: "这张照片，你应该比我更清楚来源。", sfx: "茶杯轻放桌面的清脆声", durationSeconds: 4, characterRefs: [charA.id, charB.id] },
          { id: "sh_dlg_2", number: 2, shotSize: "CU", cameraAngle: "eye", cameraMove: "dolly-in", visual: "线人特写，目光短暂躲闪后压低声音", dialogue: "别再查下去了，他们已经盯上你了。", sfx: "窗外闷雷与雨声", durationSeconds: 4, characterRefs: [charB.id] },
        ],
      }],
    },
  }, createStableWorkflowId("node", seed, "script"));
  const keyframe = createNodeFromTemplate("image", { x: 900, y: 140 }, {
    title: "双人对峙主画面",
    summary: "融合双角色与茶餐厅氛围生成定场首帧",
    content: { kind: "image", prompt: "电影剧照，深夜港式茶餐厅卡座，两位男女隔桌对峙，暖黄钨丝吊灯与窗外冷青雨夜对比，35mm 胶片质感", ratio: "16:9", resolution: "1k", count: 1 },
  }, createStableWorkflowId("node", seed, "keyframe"));
  const voice = createNodeFromTemplate("audio", { x: 900, y: 440 }, {
    title: "主角关键台词配音",
    summary: "按角色声线合成对白音轨，可拖入多轨剪辑台",
    content: { kind: "audio", text: "这张照片，你应该比我更清楚来源。" },
  }, createStableWorkflowId("node", seed, "voice"));
  const video = createNodeFromTemplate("video", { x: 1260, y: 140 }, {
    title: "对峙镜头视频候选",
    summary: "由定场主画面驱动微表情与自然运镜",
    content: { kind: "video", prompt: "镜头微推进，角色微微抬眼注视对方，窗外雨滴滑落，台灯光影稳定", generationType: "first-frame", settings: { ratio: "16:9", quality: "720p", durationSeconds: 5, generateAudio: true, count: 1 } },
  }, createStableWorkflowId("node", seed, "video"));

  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    projectId: projectId ?? createStableWorkflowId("workflow", seed),
    title: "短剧双人对白 · 声画同轨",
    prompt: "短剧双人对白声画同轨工作流",
    updatedAt: TEMPLATE_TIMESTAMP,
    nodes: [charA, charB, scene, script, keyframe, voice, video],
    edges: [
      link(seed, charA.id, script.id, "角色 A", "主角声画绑定"),
      link(seed, charB.id, script.id, "角色 B", "对手角色绑定"),
      link(seed, scene.id, script.id, "主场景", "场景空间绑定"),
      link(seed, charA.id, keyframe.id, "角色参考", "主画面人物一致"),
      link(seed, scene.id, keyframe.id, "场景参考", "茶餐厅环境一致"),
      link(seed, script.id, voice.id, "台词", "对白配音来源"),
      link(seed, keyframe.id, video.id, "首帧", "图生视频驱动"),
    ],
  };
}

function buildCommercialSpot(projectId?: string): WorkflowDocument {
  const seed = "drama-template|commercial-spot";
  const brief = createNodeFromTemplate("text", { x: 140, y: 240 }, {
    title: "产品卖点与视觉定位",
    summary: "定义产品材质、光影风格与镜头情绪",
    content: { kind: "text", body: "哑光钛合金降噪耳机，极简工业设计，深墨石材桌面与一束精准冷白侧逆光，呈现旗舰声学质感。" },
  }, createStableWorkflowId("node", seed, "brief"));
  const hero = createNodeFromTemplate("image", { x: 500, y: 240 }, {
    title: "主产品定妆图",
    summary: "确立产品外观基准，供多机位参考锁定",
    content: { kind: "image", prompt: "高端商业产品静物摄影，哑光钛合金头戴式降噪耳机置于深墨板岩台面，冷白轮廓光勾勒金属拉丝纹理，85mm 微距质感", ratio: "16:9", resolution: "1k", count: 1 },
  }, createStableWorkflowId("node", seed, "hero"));
  const closeup = createNodeFromTemplate("image", { x: 860, y: 100 }, {
    title: "材质特写镜头",
    summary: "承接主产品图，聚焦金属旋钮与耳罩细节",
    content: { kind: "image", prompt: "极近微距特写，哑光钛合金耳罩金属拉丝与精密阻尼旋钮，浅景深光斑，商业广告大片布光", ratio: "16:9", resolution: "1k", count: 1 },
  }, createStableWorkflowId("node", seed, "closeup"));
  const lifestyle = createNodeFromTemplate("image", { x: 860, y: 400 }, {
    title: "使用场景定格",
    summary: "承接主产品图，展示都市夜间通勤沉浸感",
    content: { kind: "image", prompt: "电影感广告画面，年轻创作者在落地窗夜景工作室佩戴钛合金降噪耳机专注创作，冷暖对比光影", ratio: "16:9", resolution: "1k", count: 1 },
  }, createStableWorkflowId("node", seed, "lifestyle"));
  const spotVideo = createNodeFromTemplate("video", { x: 1220, y: 180 }, {
    title: "产品展示动态镜头",
    summary: "首尾帧衔接材质特写与使用场景",
    content: { kind: "video", prompt: "镜头丝滑环绕金属耳罩缓缓拉远，冷白轮廓光随表面纹理流动，高级商业广告节奏", generationType: "first-last-frame", settings: { ratio: "16:9", quality: "720p", durationSeconds: 5, generateAudio: true, count: 1 } },
  }, createStableWorkflowId("node", seed, "spot-video"));
  const clip = createNodeFromTemplate("smart-clip", { x: 1580, y: 180 }, {
    title: "广告成片剪辑台",
    summary: "接入动态镜头与配乐，快速精剪导出",
  }, createStableWorkflowId("node", seed, "clip"));

  return {
    schemaVersion: WORKFLOW_SCHEMA_VERSION,
    projectId: projectId ?? createStableWorkflowId("workflow", seed),
    title: "商业广告 · 多机位成片链",
    prompt: "商业广告多机位产品分镜工作流",
    updatedAt: TEMPLATE_TIMESTAMP,
    nodes: [brief, hero, closeup, lifestyle, spotVideo, clip],
    edges: [
      link(seed, brief.id, hero.id, "定位", "产品提示词来源"),
      link(seed, hero.id, closeup.id, "参考", "保持产品造型一致"),
      link(seed, hero.id, lifestyle.id, "参考", "保持产品造型一致"),
      link(seed, closeup.id, spotVideo.id, "首帧", "起始特写帧"),
      link(seed, lifestyle.id, spotVideo.id, "尾帧", "落幅场景帧"),
      link(seed, spotVideo.id, clip.id, "素材", "进入剪辑成片"),
    ],
  };
}

/** 按模板 ID 生成完整可运行工作流与默认世界书。 */
export function buildDramaWorkflowTemplate(
  id: DramaTemplateId,
  projectId?: string,
): { meta: DramaWorkflowTemplateMeta; workflow: WorkflowDocument; worldbook: WorldbookDocument } | null {
  const meta = DRAMA_WORKFLOW_TEMPLATES.find((item) => item.id === id);
  if (!meta) return null;
  const workflow = id === "comic-drama"
    ? buildComicDrama(projectId)
    : id === "dialogue-scene"
      ? buildDialogueScene(projectId)
      : buildCommercialSpot(projectId);
  return { meta, workflow, worldbook: createDefaultWorldbook(workflow.projectId) };
}
