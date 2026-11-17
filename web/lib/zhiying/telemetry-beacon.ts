/**
 * 匿名页面访问 beacon。隐私红线（路线图 §6.2）：只上报粗粒度路由分组，
 * 不发送 Cookie、用户 ID、邮箱或会话指纹；服务端还会做白名单归一化。
 */
export const PAGE_VIEW_ROUTE_GROUPS = ["/", "/canvas", "/login", "/pricing", "/settings"] as const;

export type PageViewRouteGroup = (typeof PAGE_VIEW_ROUTE_GROUPS)[number] | "/other";

const PAGE_VIEW_ENDPOINT = "/api/backend/api/v1/public/telemetry/page-view";

/** 路径 → 白名单分组；动态 ID、查询串和未知页面统一归入 /other。 */
export function pageViewRouteGroup(pathname: string): PageViewRouteGroup {
  const path = (pathname || "").split(/[?#]/, 1)[0];
  if (!path) return "/other";
  if (path === "/") return "/";
  const first = `/${path.split("/").filter(Boolean)[0] ?? ""}`;
  return (PAGE_VIEW_ROUTE_GROUPS as readonly string[]).includes(first)
    ? (first as PageViewRouteGroup)
    : "/other";
}

/** 发送一次匿名 PV；失败静默（beacon 不应影响页面）。 */
export async function reportPageView(
  pathname: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetcher(PAGE_VIEW_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ routeGroup: pageViewRouteGroup(pathname) }),
      credentials: "omit",
      keepalive: true,
    });
    return response.ok;
  } catch {
    return false;
  }
}
