import { getStoredUser } from "@/lib/auth/auth-client";

/**
 * 本地存储 key 的用户作用域：协作 P0 起 key 形如 `...:u:{userId}:{projectId}`，
 * 防止同一浏览器换账号后用 A 的身份恢复/回写 B 的画布副本。
 * 未登录（匿名画布/SSR/测试）统一 `u:anon`，读写自洽。
 */
export function storageScope(): string {
  const userId = getStoredUser()?.userId;
  return userId ? `u:${userId}` : "u:anon";
}
