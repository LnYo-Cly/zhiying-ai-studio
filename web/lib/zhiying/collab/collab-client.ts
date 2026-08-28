"use client";

import type { CollabOp } from "./collab-ops";

/**
 * 画布协作 WS 客户端（P1）：信封协议 + 指数退避重连 + sync 断线补发。
 * token 经 query 传递（浏览器 WS API 不能自定义 header）；握手被拒
 * （viewer/权限）时 onClosed(permanent=true)，调用方回落 PUT 通道。
 */

export type CollabInbound =
  | { type: "snapshot"; seq: number; workflow: unknown; worldbook: unknown }
  | { type: "ops"; seq: number; actorId: string; ts: number; ops: CollabOp[] }
  | { type: "ack"; clientSeq: number; seq: number }
  | { type: "presence"; actorId: string; state: Record<string, unknown> }
  | { type: "gen-done"; submissionId: string; status: string }
  | { type: "rejected"; code: string; message: string };

export type CollabClientHandlers = {
  onMessage: (message: CollabInbound) => void;
  /** permanent=true 表示握手被拒或重连次数耗尽——回落 PUT，不再尝试。 */
  onClosed: (permanent: boolean) => void;
  onOpen: () => void;
};

const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;
const RECONNECT_ATTEMPTS = 8;

export class CollabClient {
  private socket: WebSocket | null = null;
  private lastSeq = 0;
  private clientSeq = 0;
  private attempts = 0;
  private reconnectTimer: number | null = null;
  private closed = false;
  private permanentFailure = false;

  constructor(
    private readonly endpoint: string,
    private readonly handlers: CollabClientHandlers,
  ) {}

  connect(): void {
    if (this.closed || this.socket) return;
    const socket = new WebSocket(this.endpoint);
    this.socket = socket;
    socket.onopen = () => {
      this.attempts = 0;
      this.handlers.onOpen();
    };
    socket.onmessage = (event) => this.handleMessage(event.data);
    socket.onclose = () => {
      this.socket = null;
      if (this.closed || this.permanentFailure) return;
      this.scheduleReconnect();
    };
    socket.onerror = () => {
      // onclose 随后触发，重连逻辑集中在那里
    };
  }

  private handleMessage(raw: string): void {
    let message: CollabInbound;
    try {
      message = JSON.parse(raw) as CollabInbound;
    } catch {
      return;
    }
    if (message.type === "ops" || message.type === "snapshot" || message.type === "ack") {
      this.lastSeq = Math.max(this.lastSeq, message.seq);
    }
    this.handlers.onMessage(message);
  }

  sendOps(ops: readonly CollabOp[]): void {
    if (!ops.length || !this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify({ type: "op", clientSeq: ++this.clientSeq, ops }));
  }

  sendPresence(state: Record<string, unknown>): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify({ type: "presence", state }));
  }

  private scheduleReconnect(): void {
    if (this.attempts >= RECONNECT_ATTEMPTS) {
      this.permanentFailure = true;
      this.handlers.onClosed(true);
      return;
    }
    const delay = Math.min(RECONNECT_BASE_MS * 2 ** this.attempts, RECONNECT_MAX_MS);
    this.attempts += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      // 重连后先 sync 断线区间（房间存活时补发；房间没了由服务端回 snapshot）
      this.connect();
      if (this.socket) {
        this.socket.addEventListener("open", () => {
          this.socket?.send(JSON.stringify({ type: "sync", lastSeq: this.lastSeq }));
        }, { once: true });
      }
    }, delay);
  }

  close(): void {
    this.closed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.socket?.close();
    this.socket = null;
  }

  get connected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }
}
