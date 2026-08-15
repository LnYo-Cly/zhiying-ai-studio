/**
 * AI Elements 组件依赖的 `ai` 包类型子集的本地声明（项目约束：不引入 `ai`
 * 运行时依赖）。组件内对 "ai" 的引用全部是 `import type`，编译期由本声明
 * 满足，打包产物不含 ai 运行时；词表以 harness 契约 studio-agent-api-v1 §10 为准。
 */
declare module "ai" {
  export type ChatStatus = "submitted" | "streaming" | "ready" | "error";

  export type UIMessage = {
    id: string;
    role: "system" | "user" | "assistant" | "data";
    parts: Array<{ type: string; text?: string } & Record<string, unknown>>;
  };

  export type FileUIPart = {
    type: "file";
    mediaType?: string;
    filename?: string;
    url?: string;
  };

  export type SourceDocumentUIPart = {
    type: "source-document";
    sourceId: string;
    mediaType?: string;
    title?: string;
    filename?: string;
    text?: string;
  };

  export type ToolUIPartState =
    | "input-streaming"
    | "input-available"
    | "approval-requested"
    | "approval-responded"
    | "output-available"
    | "output-denied"
    | "output-error";

  export type ToolUIPart = {
    type: `tool-${string}`;
    toolCallId: string;
    state: ToolUIPartState;
    input?: unknown;
    output?: unknown;
    errorText?: string;
  };

  export type DynamicToolUIPart = {
    type: "dynamic-tool";
    toolCallId: string;
    toolName: string;
    state: ToolUIPartState;
    input?: unknown;
    output?: unknown;
    errorText?: string;
  };
}
