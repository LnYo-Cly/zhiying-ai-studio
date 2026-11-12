import type { WorkflowNode } from "@/lib/zhiying/workflow-types";
import {
  dispatchNodeDataPatch,
  FRAME_COLORS,
  frameColorStyle,
  readFrameColor,
} from "@/lib/zhiying/canvas-node-data";

/**
 * 背板/文件夹容器节点：影策里背板是「视觉容器」——本身不产出素材、不参与生成计数，
 * 只提供一块可容纳子节点的底板。Y11a K9 增加 7 色（含默认无色）分组，
 * 颜色存 content.data.color、经节点数据写回通道持久化/协作/撤销。
 * 固定色板在明暗主题下都可辨，不写死白字/白边；旧文档无字段维持原样。
 */
export function FrameNodeLeaf({ node }: { node: WorkflowNode }) {
  const isFolder = node.content?.kind === "frame" && Boolean(node.content.data?.folder);
  const colorId = readFrameColor(node);
  const colorStyle = frameColorStyle(colorId);
  return (
    <div
      className="relative flex size-full items-start justify-start rounded-md border border-dashed border-line/60 bg-surface-app/40 px-3 py-2"
      style={colorStyle ? { ...colorStyle, borderStyle: "solid" } : undefined}
      data-node-frame
      data-frame-color={colorId === "none" ? undefined : colorId}
    >
      <span className="text-[12px] leading-5 text-ink-muted">
        {isFolder ? "文件夹" : "背板"} · 拖动节点进此区域即可收纳
      </span>
      <div className="absolute bottom-2 right-2 flex items-center gap-1" data-frame-color-picker role="group" aria-label="背板颜色">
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
            className={`size-4 rounded-full border transition ${colorId === color.id ? "ring-2 ring-ink-muted ring-offset-1" : ""}`}
            style={color.id === "none"
              ? { background: "transparent", borderColor: "var(--color-line-strong, #888)" }
              : { backgroundColor: color.fill, borderColor: color.border }}
          />
        ))}
      </div>
    </div>
  );
}
