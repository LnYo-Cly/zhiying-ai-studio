import { storageScope } from "./local-storage-scope";

/**
 * 裸 /canvas 续接锚点：记录"当前账号最近一次打开的画布项目"。
 * key 带用户作用域，换账号后不会以 A 的最近项目顶替 B 的入口。
 */
const LAST_PROJECT_PREFIX = "zhiying.canvas.lastProjectId";

export function lastProjectIdKey(): string {
  return `${LAST_PROJECT_PREFIX}:${storageScope()}`;
}

export function readLastProjectId(): string | null {
  try {
    const value = window.localStorage.getItem(lastProjectIdKey());
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

export function writeLastProjectId(projectId: string): void {
  try {
    window.localStorage.setItem(lastProjectIdKey(), projectId);
  } catch {
    // 隐私模式写入失败：仅本次会话失去续接锚点，不阻断打开。
  }
}

/** 仅当服务端确认项目已不存在时调用——清掉死锚点，避免每次裸进都白探测一次。 */
export function forgetLastProjectId(): void {
  try {
    window.localStorage.removeItem(lastProjectIdKey());
  } catch {
    // 同上。
  }
}
