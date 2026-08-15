/**
 * studio-agent SSE 订阅（契约 §3/§10.2：GET /api/v1/studio/agent/runs/{runId}/events）。
 *
 * 为什么不用原生 EventSource：鉴权走 Sa-Token Bearer 头，EventSource 无法携带
 * 自定义 Authorization 头（也不走 cookie 之外的凭据），因此这里用 fetch +
 * ReadableStream 手工解析 text/event-stream，解析器（parseEventStreamChunk）
 * 与标准 SSE 线格式一致，支持 id:/event:/data: 多行与注释行。
 *
 * 断线重连：流非正常结束（网络错误/服务端断开且未收到终态事件）时按指数退避
 * 重连（1s 起、×2、上限 30s），并带 Last-Event-ID 请求头让服务端重放。
 */
import type { AgentSseEvent } from "./types";
import { isTerminalRunEvent } from "./run-stream-reducer";

export type SseSubscribeOptions = {
  url: string;
  /** Authorization Bearer 值；由调用方从 auth-client 取。 */
  getToken: () => string | Promise<string>;
  onEvent: (event: AgentSseEvent) => void;
  /** 网络层异常（fetch 失败/流中断）时通知，用于 UI 提示重连中。 */
  onReconnecting?: (attempt: number) => void;
  signal?: AbortSignal;
  /** 退避基数，单测注入用。 */
  baseDelayMs?: number;
};

export type SseSubscription = { close: () => void };

export function subscribeRunEvents(options: SseSubscribeOptions): SseSubscription {
  const baseDelay = options.baseDelayMs ?? 1000;
  const controller = new AbortController();
  const externalSignal = options.signal;
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  let lastEventId = "";
  let attempt = 0;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  async function connect() {
    while (!closed && !controller.signal.aborted) {
      let streamEndedWithoutTerminal = true;
      try {
        const token = await options.getToken();
        const response = await fetch(options.url, {
          headers: {
            Accept: "text/event-stream",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(lastEventId ? { "Last-Event-ID": lastEventId } : {}),
          },
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok || !response.body) throw new Error(`SSE HTTP ${response.status}`);
        attempt = 0;
        await readStream(response.body, (frame) => {
          if (frame.id) lastEventId = frame.id;
          const event = parseEnvelope(frame.data);
          if (!event) return;
          options.onEvent(event);
          if (isTerminalRunEvent(event)) {
            streamEndedWithoutTerminal = false;
            closed = true; // 终态事件后服务端会关流；这里直接结束订阅
          }
        });
      } catch (error) {
        if (controller.signal.aborted || closed) return;
        void error; // 网络层错误进入重连，不向上抛
      }
      if (closed || controller.signal.aborted) return;
      if (!streamEndedWithoutTerminal) return;
      attempt += 1;
      options.onReconnecting?.(attempt);
      const delay = Math.min(baseDelay * 2 ** (attempt - 1), 30_000);
      await new Promise<void>((resolve) => { timer = setTimeout(resolve, delay); });
    }
  }

  void connect();

  return {
    close: () => {
      closed = true;
      if (timer) clearTimeout(timer);
      controller.abort();
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}

export type SseFrame = { id?: string; event?: string; data: string };

/**
 * 增量解析 text/event-stream：喂入任意切分的 chunk，吐出完整 frame。
 * 线格式：`id:`/`event:`/`data:` 行（冒号后一个空格可选），frame 以空行分隔，
 * `:` 开头为注释（心跳）。
 */
export function createEventStreamParser(onFrame: (frame: SseFrame) => void) {
  let buffer = "";
  return {
    push(chunk: string) {
      buffer += chunk;
      let boundary: number;
      while ((boundary = buffer.search(/\r?\n\r?\n/)) >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary).replace(/^\r?\n\r?\n/, "");
        const frame = parseBlock(block);
        if (frame) onFrame(frame);
      }
    },
  };
}

function parseBlock(block: string): SseFrame | null {
  let id: string | undefined;
  let event: string | undefined;
  const dataLines: string[] = [];
  for (const rawLine of block.split(/\r?\n/)) {
    if (!rawLine || rawLine.startsWith(":")) continue;
    const colon = rawLine.indexOf(":");
    const field = colon < 0 ? rawLine : rawLine.slice(0, colon);
    let value = colon < 0 ? "" : rawLine.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "data") dataLines.push(value);
    else if (field === "id") id = value;
    else if (field === "event") event = value;
  }
  if (!dataLines.length && !event && !id) return null;
  return { id, event, data: dataLines.join("\n") };
}

async function readStream(body: ReadableStream<Uint8Array>, onFrame: (frame: SseFrame) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = createEventStreamParser(onFrame);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parser.push(decoder.decode(value, { stream: true }));
  }
  parser.push(decoder.decode());
}

function parseEnvelope(data: string): AgentSseEvent | null {
  if (!data) return null;
  try {
    const parsed = JSON.parse(data) as AgentSseEvent;
    return parsed && typeof parsed.type === "string" ? parsed : null;
  } catch {
    return null; // 非 JSON 帧（如纯 ping 注释）直接忽略
  }
}
