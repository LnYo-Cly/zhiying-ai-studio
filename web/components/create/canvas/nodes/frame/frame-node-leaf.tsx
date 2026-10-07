import type { WorkflowNode } from "@/lib/zhiying/workflow-types";

/**
 * 背板/文件夹容器节点：影策里背板是「视觉容器」——本身不产出素材、不参与生成计数，
 * 只提供一块可容纳子节点的底板。所以它的真实内容就是一块空容器提示，不是占位图。
 * 折叠/展开、整体移动、复制含内容等容器交互属公共交互任务，这里只负责内容渲染。
 */
export function FrameNodeLeaf({ node }: { node: WorkflowNode }) {
  const isFolder = node.content?.kind === "frame" && Boolean(node.content.data?.folder);
  return (
    <div
      className="flex size-full items-start justify-start rounded-md border border-dashed border-line/60 bg-surface-app/40 px-3 py-2"
      data-node-frame
    >
      <span className="text-[12px] leading-5 text-ink-muted">
        {isFolder ? "文件夹" : "背板"} · 拖动节点进此区域即可收纳
      </span>
    </div>
  );
}
