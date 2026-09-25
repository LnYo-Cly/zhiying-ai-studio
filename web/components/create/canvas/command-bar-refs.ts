import type { AgentMentionItem } from "@/components/agent/agent-panel-types";
import type { AgentSendAttachment } from "@/lib/zhiying/studio-agent/types";
import { createProjectAsset, uploadProjectAssetFile } from "@/lib/zhiying/library-asset-api";

/** 命令条引用项：Agent mention 项 + 结构化附件映射（§2.4 attachments）。
 *  attachment 缺省的条目（世界书/模型等非节点资产源）提交时回落为 @label 文本前缀，
 *  与 AgentPanel mention→payload 语义一致。 */
export type CommandBarRefItem = AgentMentionItem & { attachment?: AgentSendAttachment };

/** 草稿末尾的 @ 查询词（与 AgentPanel 同规则）：空串 = 刚敲 @，null = 未在查询态。 */
export function commandBarMentionQuery(draft: string): string | null {
  return draft.match(/@([^\s@]*)$/u)?.[1] ?? null;
}

/** 按查询词过滤候选（label/kind 包含匹配、大小写不敏感），与 AgentPanel 同规则，最多 6 条。 */
export function filterCommandBarRefs(items: CommandBarRefItem[], query: string): CommandBarRefItem[] {
  const q = query.toLowerCase();
  return items.filter((item) => item.label.toLowerCase().includes(q) || item.kind.toLowerCase().includes(q)).slice(0, 6);
}

/** 给既有 agentMentionItems 标注结构化附件目标：命中节点集 → node 引用，命中资产集 → asset 引用。 */
export function attachRefTargets(
  items: AgentMentionItem[],
  ids: { nodeIds: { has: (id: string) => boolean }; assetIds: { has: (id: string) => boolean } },
): CommandBarRefItem[] {
  return items.map((item) => ({
    ...item,
    attachment: ids.nodeIds.has(item.id)
      ? { kind: "node" as const, nodeId: item.id }
      : ids.assetIds.has(item.id)
        ? { kind: "asset" as const, assetId: item.id }
        : undefined,
  }));
}

/** 粘贴图片懒升级为项目资产：createProjectAsset(reference_image) + 文件上传 → asset 引用附件。 */
export async function uploadCommandBarDraft(projectId: string, file: File): Promise<AgentSendAttachment> {
  const fileName = file.name || `paste-${Date.now()}.png`;
  const asset = await createProjectAsset(projectId, {
    type: "reference_image",
    name: fileName,
    metadata: { role: "paste-attachment" },
  });
  await uploadProjectAssetFile(projectId, asset.assetId, file, fileName, "original");
  return { kind: "asset", assetId: asset.assetId };
}
