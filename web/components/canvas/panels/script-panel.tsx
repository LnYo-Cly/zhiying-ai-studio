"use client";

import { useState, useCallback, useEffect } from "react";
import { Sparkles } from "lucide-react";
import type { WorkflowNode, NodeContent, ScriptShot } from "@/lib/zhiying/workflow-model";
import { api } from "@/lib/auth/auth-client";
import { MentionInput, type MentionItem, type NodeRef } from "@/components/canvas/mention-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export interface ScriptPanelProps {
  node: WorkflowNode;
  onContentChange: (content: NodeContent) => void;
  mentionItems?: MentionItem[];
  /** Upstream node contents for auto-filling context (data flow feature) */
  upstreamContent?: Array<{ kind: string; title: string; content?: NodeContent }>;
}

const SHOT_TYPES = ["特写", "近景", "中景", "全景", "远景"] as const;
const CAMERA_MOVES = ["推", "拉", "摇", "移", "跟", "固定"] as const;

const fieldCls =
  "bg-surface-node border border-line-soft rounded-md text-xs text-ink-soft focus:border-line-strong outline-none px-2 py-1 w-full";
const labelCls = "text-[11px] font-semibold text-ink-muted";

/**
 * Script node panel: structured shot editor + AI generation button.
 * Every edit is emitted immediately (no debounce).
 */
export function ScriptPanel({ node, onContentChange, mentionItems, upstreamContent }: ScriptPanelProps) {
  const initialShots = node.content?.kind === "script" ? node.content.shots : [];
  const [shots, setShots] = useState<ScriptShot[]>(initialShots);
  const [contextInput, setContextInput] = useState("");
  const [refs, setRefs] = useState<NodeRef[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [autoFilledFrom, setAutoFilledFrom] = useState<Set<string>>(new Set());

  // Reset when the node changes (prevents cross-node data bleed)
  useEffect(() => {
    setShots(node.content?.kind === "script" ? node.content.shots : []);
  }, [node.id]);

  // Auto-fill context from upstream text nodes (data flow feature)
  useEffect(() => {
    if (!upstreamContent || upstreamContent.length === 0) return;

    // Find text nodes with content that haven't been auto-filled yet
    const textNodes = upstreamContent.filter(
      (up) => up.kind === "text" && up.content?.kind === "text" && !autoFilledFrom.has(up.title)
    );

    if (textNodes.length === 0) return;

    // Combine all upstream text content
    const combinedText = textNodes
      .map((up) => `【${up.title}】\n${(up.content as { kind: "text"; body: string }).body}`)
      .join("\n\n");

    if (combinedText.trim()) {
      setContextInput(combinedText);
      // Mark these nodes as auto-filled
      setAutoFilledFrom(new Set([...autoFilledFrom, ...textNodes.map((n) => n.title)]));
    }
  }, [upstreamContent, autoFilledFrom]);

  const emitChange = useCallback(
    (next: ScriptShot[]) => {
      setShots(next);
      onContentChange({ kind: "script", shots: next });
    },
    [onContentChange],
  );

  const updateShot = useCallback(
    (index: number, patch: Partial<ScriptShot>) => {
      const next = shots.map((s, i) => (i === index ? { ...s, ...patch } : s));
      emitChange(next);
    },
    [shots, emitChange],
  );

  const addShot = useCallback(() => {
    const newShot: ScriptShot = {
      number: shots.length + 1,
      shotType: SHOT_TYPES[2], // 中景
      cameraMove: CAMERA_MOVES[5], // 固定
      visual: "",
      dialogue: "",
      duration: 5,
    };
    emitChange([...shots, newShot]);
  }, [shots, emitChange]);

  const removeShot = useCallback(
    (index: number) => {
      const next = shots
        .filter((_, i) => i !== index)
        .map((s, i) => ({ ...s, number: i + 1 }));
      emitChange(next);
    },
    [shots, emitChange],
  );

  const handleAiGenerate = useCallback(async () => {
    const context = contextInput.trim();
    if (!context || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const result = await api<{
        shots: ScriptShot[];
        model?: string;
        rawText?: string;
      }>("/api/v1/script/generate", {
        method: "POST",
        body: { context, modelId: "minimax-m3" },
      });
      if (!result.shots || result.shots.length === 0) {
        throw new Error("返回的分镜列表为空，请稍后重试。");
      }
      onContentChange({ kind: "script", shots: result.shots });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "分镜生成失败，请稍后重试。");
    } finally {
      setAiLoading(false);
    }
  }, [contextInput, aiLoading, onContentChange]);

  return (
    <div className="flex h-full flex-col p-4">
      {/* header row */}
      <div className="mb-2 flex items-center justify-between">
        <span className={labelCls}>分镜列表（{shots.length}）</span>
        <Button
          type="button"
          variant="outline" className="border-line text-ink-muted h-auto rounded-md px-3 py-1.5 text-xs hover:bg-surface-hover"
          onClick={addShot}
        >
          + 添加镜头
        </Button>
      </div>

      {/* shot list */}
      {shots.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-xs text-ink-floor">
          暂无分镜，点击&quot;添加镜头&quot;开始
        </div>
      ) : (
        <div className="flex-1 space-y-2 overflow-y-auto">
          {shots.map((shot, i) => (
            <div
              key={i}
              className="rounded-md border border-line-soft border-b bg-surface-deep p-2"
            >
              {/* row 1: number + delete */}
              <div className="mb-2 flex items-center justify-between">
                <span className={labelCls}>镜头 {shot.number}</span>
                <button
                  type="button"
                  className="text-[10px] text-ink-floor transition hover:text-red-400"
                  onClick={() => removeShot(i)}
                >
                  删除
                </button>
              </div>

              {/* row 2: 景别 / 运镜 / 时长 */}
              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col gap-1">
                  <label className={labelCls}>景别</label>
                  <Select value={shot.shotType} onValueChange={(next) => { if (next) updateShot(i, { shotType: next }); }}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {SHOT_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className={labelCls}>运镜</label>
                  <Select value={shot.cameraMove} onValueChange={(next) => { if (next) updateShot(i, { cameraMove: next }); }}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {CAMERA_MOVES.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className={labelCls}>时长(秒)</label>
                  <input
                    type="number"
                    min={1}
                    value={shot.duration}
                    onChange={(e) =>
                      updateShot(i, { duration: Number(e.target.value) || 0 })
                    }
                    className={fieldCls}
                  />
                </div>
              </div>

              {/* row 3: 画面描述 */}
              <div className="mt-2 flex flex-col gap-1">
                <label className={labelCls}>画面描述</label>
                <textarea
                  value={shot.visual}
                  onChange={(e) => updateShot(i, { visual: e.target.value })}
                  rows={2}
                  className={`${fieldCls} resize-none`}
                />
              </div>

              {/* row 4: 台词 */}
              <div className="mt-2 flex flex-col gap-1">
                <label className={labelCls}>台词</label>
                <textarea
                  value={shot.dialogue}
                  onChange={(e) => updateShot(i, { dialogue: e.target.value })}
                  rows={2}
                  className={`${fieldCls} resize-none`}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* AI generation area */}
      <div className="mt-3 shrink-0 space-y-2">
        <MentionInput
          value={contextInput}
          onChange={(text, newRefs) => { setContextInput(text); setRefs(newRefs); }}
          items={mentionItems ?? []}
          refs={refs}
          placeholder="请输入剧情方向，例如：都市女孩雨夜天台与好友告别的场景… 输入 @ 引用画布节点"
          rows={2}
        />
        {aiError ? (
          <Alert variant="destructive" className="rounded-md border-red-900/60 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-300">
            {aiError}
          </Alert>
        ) : null}
        <button
          type="button"
          className="h-auto w-full rounded-md px-3 py-1.5 text-xs font-bold transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          onClick={handleAiGenerate}
          disabled={aiLoading || !contextInput.trim()}
        >
          {aiLoading ? "生成中…" : (<span className="inline-flex items-center gap-1.5"><Sparkles className="size-3.5" aria-hidden="true" />AI 生成分镜</span>)}
        </button>
        {!contextInput.trim() ? (
          <div className="text-center text-[10px] text-ink-floor">请先输入剧情方向</div>
        ) : null}
      </div>
    </div>
  );
}
