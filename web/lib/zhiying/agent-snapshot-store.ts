// W2c 消息级快照持久化：每条应用了画布操作的 Agent 消息携带 {before, after}
// 工作区快照，按 callId 落 localStorage——刷新/切会话后按服务端消息 tool part
// 的 callId 回挂，Restore 锚点在重载后仍然成立。
//
// 体积治理（Kimu 反模式：整树深拷贝无上限）：每会话条目封顶 + 序列化字节封顶
// 逐出最旧；写盘前走 sanitizeWorkflowMediaForPersist 把可再生的媒体 URL 引用化
// （assetId 留在节点上，URL 由 rehydrateWorkflowMedia 回来时重建）。
// 落盘数据经 zod 校验，坏数据整体降级为空——不崩、不半挂。

import { z } from "zod";

import type { WorkflowDocument } from "./workflow-model";
import type { WorkspaceSnapshot } from "./workspace-ops";
import { sanitizeWorkflowMediaForPersist } from "./canvas-media-persist";

const STORAGE_PREFIX = "zhiying.agent.snapshots.v1.";

/** 每会话快照条数上限（与内存撤销栈 8 量级一致，略宽以覆盖双写间隔）。 */
export const AGENT_SNAPSHOT_MAX_ENTRIES = 12;
/** 单会话序列化字节上限：超过逐出最旧；单条超限整条不存。 */
export const AGENT_SNAPSHOT_MAX_BYTES = 1_400_000;

export type AgentSnapshotRecord = {
  /** 持久锚点：服务端 assistant 消息 tool part 的 callId；缺省回退 waitId。 */
  callId: string;
  createdAt: string;
  before: WorkspaceSnapshot;
  after: WorkspaceSnapshot;
};

const snapshotSideSchema = z.object({
  workflow: z.unknown(),
  worldbook: z.unknown(),
});
const recordSchema = z.object({
  callId: z.string().min(1),
  createdAt: z.string().min(1),
  before: snapshotSideSchema,
  after: snapshotSideSchema,
});
const storeSchema = z.object({ version: z.literal(1), items: z.array(recordSchema) });

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** 结构守卫：快照至少得有 nodes 数组，否则 restore 会落地一份空画布。 */
function isSnapshotSide(value: unknown): value is WorkspaceSnapshot {
  if (!value || typeof value !== "object") return false;
  const workflow = (value as { workflow?: unknown }).workflow;
  return Boolean(workflow && typeof workflow === "object" && Array.isArray((workflow as WorkflowDocument).nodes));
}

function validRecord(value: unknown): value is AgentSnapshotRecord {
  const parsed = recordSchema.safeParse(value);
  return parsed.success && isSnapshotSide(parsed.data.before) && isSnapshotSide(parsed.data.after);
}

export function loadAgentSnapshots(storage: StorageLike | null | undefined, sessionId: string): AgentSnapshotRecord[] {
  if (!storage || !sessionId) return [];
  let raw: string | null = null;
  try { raw = storage.getItem(STORAGE_PREFIX + sessionId); } catch { return []; }
  if (!raw) return [];
  try {
    const parsed = storeSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) { storage.removeItem(STORAGE_PREFIX + sessionId); return []; }
    return parsed.data.items.filter(validRecord) as AgentSnapshotRecord[];
  } catch {
    try { storage.removeItem(STORAGE_PREFIX + sessionId); } catch { /* ignore */ }
    return [];
  }
}

function persistableSide(snapshot: WorkspaceSnapshot): WorkspaceSnapshot {
  return { workflow: sanitizeWorkflowMediaForPersist(snapshot.workflow), worldbook: snapshot.worldbook };
}

/**
 * 追加一条快照并落盘。返回 false 表示配额内也塞不下（单条超限）——
 * 调用方只把它当尽力而为的持久层，不阻断操作本身。
 */
export function appendAgentSnapshot(
  storage: StorageLike | null | undefined,
  sessionId: string,
  record: AgentSnapshotRecord,
): boolean {
  if (!storage || !sessionId) return false;
  const items = [
    ...loadAgentSnapshots(storage, sessionId).filter((item) => item.callId !== record.callId),
    {
      callId: record.callId,
      createdAt: record.createdAt,
      before: persistableSide(record.before),
      after: persistableSide(record.after),
    },
  ].slice(-AGENT_SNAPSHOT_MAX_ENTRIES);
  while (items.length && JSON.stringify({ version: 1, items }).length > AGENT_SNAPSHOT_MAX_BYTES) items.shift();
  if (!items.length) return false;
  try {
    storage.setItem(STORAGE_PREFIX + sessionId, JSON.stringify({ version: 1, items }));
    return true;
  } catch {
    return false;
  }
}

export function clearAgentSnapshots(storage: StorageLike | null | undefined, sessionId: string) {
  try { storage?.removeItem(STORAGE_PREFIX + sessionId); } catch { /* ignore */ }
}
