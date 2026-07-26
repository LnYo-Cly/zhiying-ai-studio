"use client";

import { useState, useCallback, useEffect } from "react";
import type { WorkflowNode, NodeContent, ScriptShot } from "@/lib/zhiying/workflow-model";

export interface ScriptPanelProps {
  node: WorkflowNode;
  onContentChange: (content: NodeContent) => void;
}

const SHOT_TYPES = ["特写", "近景", "中景", "全景", "远景"] as const;
const CAMERA_MOVES = ["推", "拉", "摇", "移", "跟", "固定"] as const;

const fieldCls =
  "bg-[#202225] border border-[#303237] rounded-md text-xs text-[#e0e1e4] focus:border-[#565b64] outline-none px-2 py-1 w-full";
const labelCls = "text-[10px] font-semibold text-[#9ca0a8]";

/**
 * Script node panel: structured shot editor + AI generation button.
 * Every edit is emitted immediately (no debounce).
 */
export function ScriptPanel({ node, onContentChange }: ScriptPanelProps) {
  const initialShots = node.content?.kind === "script" ? node.content.shots : [];
  const [shots, setShots] = useState<ScriptShot[]>(initialShots);

  // Reset when the node changes (prevents cross-node data bleed)
  useEffect(() => {
    setShots(node.content?.kind === "script" ? node.content.shots : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id]);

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

  return (
    <div className="flex h-full flex-col p-4">
      {/* header row */}
      <div className="mb-2 flex items-center justify-between">
        <span className={labelCls}>分镜列表（{shots.length}）</span>
        <button
          type="button"
          className="border border-[#35383e] text-[#858a93] rounded-md px-3 py-1.5 text-xs hover:bg-[#2a2c30]"
          onClick={addShot}
        >
          + 添加镜头
        </button>
      </div>

      {/* shot list */}
      {shots.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-xs text-[#6b7079]">
          暂无分镜，点击&quot;添加镜头&quot;开始
        </div>
      ) : (
        <div className="flex-1 space-y-2 overflow-y-auto">
          {shots.map((shot, i) => (
            <div
              key={i}
              className="rounded-md border border-[#2a2c30] border-b bg-[#1d2024] p-2"
            >
              {/* row 1: number + delete */}
              <div className="mb-2 flex items-center justify-between">
                <span className={labelCls}>镜头 {shot.number}</span>
                <button
                  type="button"
                  className="text-[10px] text-[#777c85] transition hover:text-red-400"
                  onClick={() => removeShot(i)}
                >
                  删除
                </button>
              </div>

              {/* row 2: 景别 / 运镜 / 时长 */}
              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col gap-1">
                  <label className={labelCls}>景别</label>
                  <select
                    value={shot.shotType}
                    onChange={(e) => updateShot(i, { shotType: e.target.value })}
                    className={fieldCls}
                  >
                    {SHOT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className={labelCls}>运镜</label>
                  <select
                    value={shot.cameraMove}
                    onChange={(e) => updateShot(i, { cameraMove: e.target.value })}
                    className={fieldCls}
                  >
                    {CAMERA_MOVES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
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

      {/* AI generation button */}
      <div className="mt-3 shrink-0">
        <button
          type="button"
          className="w-full rounded-md bg-[#f1f1f2] px-3 py-1.5 text-xs font-bold text-[#18191b]"
          onClick={() => alert("即将上线")}
        >
          🤖 AI 生成分镜
        </button>
      </div>
    </div>
  );
}
