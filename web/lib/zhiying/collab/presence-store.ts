"use client";

/** presence 状态存储（P1-4）：per-tab 记录、30s 超时移除（awareness 语义的客户端半边）。 */

export type RemotePresence = {
  actorId: string;
  tabId: string;
  name: string;
  color: string;
  cursor: { x: number; y: number } | null;
  camera: { x: number; y: number; zoom: number } | null;
  /** bring-everyone-to-me 一次性令牌（时间戳）：接收端据此进入跟随态。 */
  bring?: number;
  selectedNodeIds: string[];
  lastSeen: number;
};

const PRESENCE_TIMEOUT_MS = 30_000;

/** userId 哈希出稳定颜色（头像/光标/选区同色——Miro 式色彩礼仪）。 */
export function presenceColor(actorId: string): string {
  let hash = 0;
  for (let index = 0; index < actorId.length; index += 1) {
    hash = (hash * 31 + actorId.charCodeAt(index)) | 0;
  }
  const palette = ["#f87171", "#fb923c", "#fbbf24", "#4ade80", "#38bdf8", "#818cf8", "#c084fc", "#f472b6"];
  return palette[Math.abs(hash) % palette.length];
}

/** 同 actor 多 tab 归并：光标取最新 tab，名字带 (N 窗口) 标记。 */
export function collapseTabs(presences: Map<string, RemotePresence>): RemotePresence[] {
  const byActor = new Map<string, RemotePresence[]>();
  for (const presence of presences.values()) {
    const list = byActor.get(presence.actorId) ?? [];
    list.push(presence);
    byActor.set(presence.actorId, list);
  }
  const collapsed: RemotePresence[] = [];
  for (const tabs of byActor.values()) {
    tabs.sort((a, b) => b.lastSeen - a.lastSeen);
    const primary = tabs[0];
    collapsed.push(tabs.length > 1 ? { ...primary, name: `${primary.name} (${tabs.length} 窗口)` } : primary);
  }
  return collapsed;
}

/** 清理超时记录（调用方定时驱动）。 */
export function evictStale(presences: Map<string, RemotePresence>): boolean {
  const now = Date.now();
  let removed = false;
  for (const [key, presence] of presences) {
    if (now - presence.lastSeen > PRESENCE_TIMEOUT_MS) {
      presences.delete(key);
      removed = true;
    }
  }
  return removed;
}
