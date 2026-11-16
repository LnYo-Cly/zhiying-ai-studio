const BACKEND_BASE_URL = process.env.ZHIYING_BACKEND_URL ?? "http://127.0.0.1:8080";

// SSE 长连接：禁止静态化；与后端 SseEmitter 5min 对齐，避免代理先断流触发 ERR_INCOMPLETE_CHUNKED_ENCODING。
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return proxy(request, context);
}

export async function POST(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return proxy(request, context);
}

export async function PUT(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return proxy(request, context);
}

export async function PATCH(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return proxy(request, context);
}

export async function DELETE(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return proxy(request, context);
}

async function proxy(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const source = new URL(request.url);
  const target = new URL(path.join("/"), `${BACKEND_BASE_URL.replace(/\/$/, "")}/`);
  target.search = source.search;

  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("connection");
  headers.delete("content-length");
  // 保留浏览器侧真实来源：后端 Origin 校验据此重建 baseUrl（代理转发会让 serverName 变成 127.0.0.1:8080，
  // 不带这两个头时同源请求会被误判 auth_origin_rejected 并清掉会话 cookie）。
  headers.set("x-forwarded-host", source.host);
  headers.set("x-forwarded-proto", source.protocol.replace(":", ""));

  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  const upstream = await fetch(target, {
    method,
    headers,
    body: hasBody ? await request.arrayBuffer() : undefined,
    cache: "no-store",
    // 3xx 原样交给浏览器：OIDC authorize/callback 的 302 若被服务端跟随，会把 IdP 页面或站内页面当成代理响应返回。
    redirect: "manual",
  });

  // Set-Cookie 必须显式转发：undici fetch 的 set-cookie 不进 Headers 常规序列化，
  // 直接返回 upstream Response 会把后端下发的 zhiying_rt 会话 cookie 静默丢掉
  // （曾导致：登录成功但 /canvas 服务端门控读不到 cookie，被误踢回 /login）。
  const contentType = upstream.headers.get("content-type") ?? "";
  const isEventStream = contentType.includes("text/event-stream");
  const setCookies = upstream.headers.getSetCookie();
  // 普通响应且无 Set-Cookie：直接透传 body 流。
  if (!setCookies.length && !isEventStream) return upstream;

  const responseHeaders = new Headers(upstream.headers);
  if (isEventStream) {
    // 禁缓冲：nginx/Next 中间层否则可能攒包后半截断，浏览器报 ERR_INCOMPLETE_CHUNKED_ENCODING。
    responseHeaders.set("cache-control", "no-cache, no-transform");
    responseHeaders.set("connection", "keep-alive");
    responseHeaders.set("x-accel-buffering", "no");
    responseHeaders.delete("content-length");
    responseHeaders.delete("content-encoding");
  }
  const response = new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
  for (const cookie of setCookies) response.headers.append("set-cookie", cookie);
  return response;
}
