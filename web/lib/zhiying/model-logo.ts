/**
 * 模型品牌 logo（models.dev）同源代理：上游下发 `cache-control: public, max-age=0,
 * must-revalidate`，每个 <img> 都会重新验证（模型列表逐项渲染 = 逐项请求）。
 * 代理层改发长缓存头，浏览器一天内只回源一次。
 */

export const MODEL_LOGO_CACHE_CONTROL = "public, max-age=86400, immutable";

const LOGO_BASE_URL = "https://models.dev/logos";
// models.dev 的 provider 标识（如 openai / agnes）：只允许这一种形状，拒绝路径拼接。
const PROVIDER_PATTERN = /^[a-z0-9-]+$/;

export function modelLogoUrl(provider: string) {
  return `/api/model-logo?provider=${encodeURIComponent(provider)}`;
}

export async function fetchModelLogo(provider: string): Promise<Response> {
  if (!PROVIDER_PATTERN.test(provider)) return new Response(null, { status: 400 });
  const upstream = await fetch(`${LOGO_BASE_URL}/${provider}.svg`, { cache: "no-store" });
  if (!upstream.ok) return new Response(null, { status: upstream.status });
  return new Response(upstream.body, {
    headers: {
      "content-type": upstream.headers.get("content-type") ?? "image/svg+xml",
      "cache-control": MODEL_LOGO_CACHE_CONTROL,
    },
  });
}
