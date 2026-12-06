import { Folder } from "lucide-react";
import type { WorkflowNode } from "@/lib/zhiying/workflow-types";
import {
  dispatchNodeDataPatch,
  FRAME_COLORS,
  frameColorStyle,
  isFolderNode,
  readFrameColor,
} from "@/lib/zhiying/canvas-node-data";

/**
 * 背板/文件夹容器节点：作为「视觉容器」，本身不产出素材、不参与生成计数，
 * 只提供一块可容纳子节点的底板。Y11a K9 增加 7 色（含默认无色）分组，
 * 颜色存 content.data.color、经节点数据写回通道持久化/协作/撤销。
 * K11 文件夹复用 frame kind，但用 data.folder 标记，并以标签页头部与实线边框区分背板；
 * 折叠态由容器铬件写入 content.data.folderCollapsed（同一 data 写回通道）。
 * Y11 补强：锁定容器不渲染色板（不可改色）；未锁定时色板默认渐隐，只在悬停/内部焦点时显现，
 * 去掉满屏常驻圆点噪声——DOM 仍渲染按钮，键盘聚焦与测试点击照常可用。
 * 固定色板在明暗主题下都可辨，不写死白字/白边；旧文档无字段维持原样。
 */
export function FrameNodeLeaf({ node }: { node: WorkflowNode }) {
  const isFolder = isFolderNode(node);
  const colorId = readFrameColor(node);
  const colorStyle = frameColorStyle(colorId);
  const locked = node.locked === true;
  return (
    <div
      className={`relative flex size-full flex-col items-start justify-start px-3 py-2 ${locked ? "" : "group/frame "}${isFolder ? "rounded-[11px] border border-solid border-line-strong bg-surface-node/75" : "rounded-[11px] border border-dashed border-line/65 bg-surface-hover/25"}`}
      style={colorStyle ? { ...colorStyle, borderStyle: "solid" } : undefined}
      data-node-frame
      data-node-folder={isFolder ? "true" : undefined}
      data-frame-color={colorId === "none" ? undefined : colorId}
    >
      {isFolder ? (
        <div
          data-folder-tab
          className="absolute inset-x-0 top-0 flex h-7 items-center gap-1.5 rounded-t-[11px] border-b border-line-soft bg-surface-hover/55 px-2.5 text-[11px] font-medium text-ink-soft"
        >
          <Folder className="size-3.5 shrink-0 text-ink-muted" />
          <span className="shrink-0">文件夹</span>
          <span className="min-w-0 truncate text-ink-muted">{node.title}</span>
        </div>
      ) : null}
      <span className={`text-[12px] leading-5 text-ink-muted ${isFolder ? "mt-7" : ""}`}>
        {isFolder ? "拖动节点进此区域即可收纳" : "背板 · 拖动节点进此区域即可收纳"}
      </span>
      {locked ? null : (
        <div
          className="absolute bottom-2 right-2 flex items-center gap-1 opacity-0 transition-opacity group-hover/frame:opacity-100 focus-within:opacity-100"
          data-frame-color-picker
          role="group"
          aria-label="背板颜色"
        >
          {FRAME_COLORS.map((color) => (
            <button
              key={color.id}
              type="button"
              data-frame-swatch={color.id}
              aria-label={`背板颜色：${color.label}`}
              aria-pressed={colorId === color.id}
              title={color.label}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                dispatchNodeDataPatch(node.id, { color: color.id });
              }}
              className={`size-4 rounded-full border transition ${colorId === color.id ? "ring-2 ring-canvas-emphasis ring-offset-1 ring-offset-surface-node" : ""}`}
              style={color.id === "none"
                ? { background: "transparent", borderColor: "var(--ln-strong)" }
                : { backgroundColor: color.fill, borderColor: color.border }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
