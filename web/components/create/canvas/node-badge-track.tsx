"use client";

import { getTextContentPlainText, type WorkflowNode } from "@/lib/zhiying/workflow-model";

/**
 * 节点四角 badge 体系：
 * 左上状态徽已有 NodeStatusBadge；本文件管右上（存储/计数/kind）+ 左下（标签/模型）+ 右下（量度）。
 * 不跟：版本圈/批量主图（无对应概念）、未关联（项目制）、锁定（标题行已有）。
 */
export type NodeBadges = {
  /** 右上存储态：有 assetIds=已上传；有内容无 assetIds=本地。 */
  storage?: "uploaded" | "local";
  /** 右上计数：多图 `图片N`。 */
  count?: string;
  /** 右上 kind 标识：director=`3D`。 */
  kindTag?: string;
  /** 左下标签：最多 3 个，多出记 overflow。 */
  tags: string[];
  tagsOverflow: number;
  /** 左下生成模型。 */
  model?: string;
  /** 右下量度：音频 `M:SS` / 文本 `N字` / 脚本 `N镜`。 */
  metric?: string;
};

function hasLocalContent(node: WorkflowNode): boolean {
  const content = node.content;
  if (!content) return false;
  switch (content.kind) {
    case "image": return Boolean(content.url ?? content.base64 ?? (content.urls?.length ? content.urls[0] : undefined));
    case "video": return Boolean(content.videoUrl);
    case "audio": return Boolean(content.audioUrl ?? content.base64);
    case "text": return getTextContentPlainText(content).trim().length > 0;
    default: return false;
  }
}

function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

/** 从节点派生 badge 数据：纯函数，逻辑单测覆盖，探针只验挂载与真实交互链路。 */
export function deriveNodeBadges(node: WorkflowNode): NodeBadges {
  const content = node.content;
  const assetCount = content && "assetIds" in content && Array.isArray(content.assetIds) ? content.assetIds.length : 0;
  const storage = assetCount > 0 ? "uploaded" : hasLocalContent(node) ? "local" : undefined;

  const imageUrls = content?.kind === "image" && Array.isArray(content.urls) ? content.urls.length : 0;
  const count = imageUrls > 1 ? `图片${imageUrls}` : undefined;
  const kindTag = node.kind === "director" ? "3D" : undefined;

  const tags = node.tags.slice(0, 3);
  const tagsOverflow = Math.max(0, node.tags.length - 3);
  const model = (content?.kind === "image" || content?.kind === "video") && content.model ? content.model : undefined;

  let metric: string | undefined;
  if (content?.kind === "audio" && content.durationMs && content.durationMs > 0) {
    metric = formatDuration(content.durationMs);
  } else if (content?.kind === "text") {
    const length = getTextContentPlainText(content).trim().length;
    if (length > 0) metric = `${length}字`;
  } else if (content?.kind === "script") {
    // V1 { shots } 与 V2 { scenes[].shots[] } 双读。
    const shots = "shots" in content ? content.shots.length
      : "scenes" in content ? content.scenes.reduce((sum, scene) => sum + scene.shots.length, 0) : 0;
    if (shots > 0) metric = `${shots}镜`;
  }
  return { storage, count, kindTag, tags, tagsOverflow, model, metric };
}

const STORAGE_LABEL = { uploaded: "已上传", local: "本地" } as const;

function Badge({ label, title, accent }: { label: string; title?: string; accent?: boolean }) {
  return (
    <span
      title={title}
      className="max-w-full shrink-0 truncate rounded-lg border border-line-soft/60 px-1.5 py-0.5 text-[11px] font-medium leading-none backdrop-blur-sm"
      style={accent
        ? { background: "color-mix(in oklch, var(--color-primary) 18%, transparent)", borderColor: "color-mix(in oklch, var(--color-primary) 28%, transparent)", color: "var(--color-primary)" }
        : { background: "color-mix(in srgb, var(--color-surface-toolbar) 88%, transparent)", color: "var(--color-ink-soft)" }}
    >
      {label}
    </span>
  );
}

/** 卡内三轨 badge 叠层：全指针穿透，纯展示。 */
export function NodeBadgeOverlays({ node }: { node: WorkflowNode }) {
  const badges = deriveNodeBadges(node);
  const hasTopRight = Boolean(badges.storage ?? badges.count ?? badges.kindTag);
  const hasBottomLeft = badges.tags.length > 0 || Boolean(badges.model);
  const hasBottomRight = Boolean(badges.metric);
  if (!hasTopRight && !hasBottomLeft && !hasBottomRight) return null;
  return (
    <div data-node-badges className="pointer-events-none absolute inset-0 z-10">
      {hasTopRight ? (
        <div data-badge-track="top-right" className="absolute right-2 top-2 flex min-w-0 max-w-[calc(100%-16px)] items-center justify-end gap-1">
          {badges.storage ? <span data-badge="storage"><Badge label={STORAGE_LABEL[badges.storage]} title={badges.storage === "uploaded" ? "已上传到云端资产" : "本地内容，尚未上传"} accent={badges.storage === "uploaded"} /></span> : null}
          {badges.count ? <span data-badge="count"><Badge label={badges.count} title={`共 ${badges.count}`} /></span> : null}
          {badges.kindTag ? <span data-badge="kind"><Badge label={badges.kindTag} title="3D 导演节点" /></span> : null}
        </div>
      ) : null}
      {hasBottomLeft ? (
        <div data-badge-track="bottom-left" className="absolute bottom-2 left-2 flex min-w-0 max-w-[60%] flex-wrap items-end gap-1">
          {badges.tags.map((tag) => <span key={tag} data-badge="tag"><Badge label={tag} /></span>)}
          {badges.tagsOverflow > 0 ? <span data-badge="tag-overflow"><Badge label={`+${badges.tagsOverflow}`} title={node.tags.slice(3).join("、")} /></span> : null}
          {badges.model ? <span data-badge="model"><Badge label={badges.model} title={`生成模型 ${badges.model}`} /></span> : null}
        </div>
      ) : null}
      {hasBottomRight && badges.metric ? (
        <div data-badge-track="bottom-right" className="absolute bottom-2 right-2 flex min-w-0 max-w-[35%] items-center justify-end">
          <span data-badge="metric"><Badge label={badges.metric} title={badges.metric} /></span>
        </div>
      ) : null}
    </div>
  );
}
