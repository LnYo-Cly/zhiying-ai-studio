"use client";

import { useEffect, useRef, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import type {
  WorkflowNode,
  NodeContent,
  SceneProfile,
} from "@/lib/zhiying/workflow-model";

export interface ScenePanelProps {
  node: WorkflowNode;
  onContentChange: (content: NodeContent) => void;
}

const LIGHTING_OPTIONS = ["冷色", "暖色", "自然光", "霓虹"] as const;
const TIME_OF_DAY_OPTIONS = ["清晨", "白天", "黄昏", "夜晚"] as const;

const inputClass =
  "w-full bg-surface-node border border-line-soft rounded-md text-xs text-ink-soft focus:border-line-strong outline-none";

const EMPTY_PROFILE: SceneProfile = {
  location: "",
  lighting: LIGHTING_OPTIONS[0],
  mood: "",
  timeOfDay: TIME_OF_DAY_OPTIONS[0],
  referenceImages: [],
};

export function ScenePanel({ node, onContentChange }: ScenePanelProps) {
  const stored =
    node.content?.kind === "scene" ? node.content.profile : EMPTY_PROFILE;

  const [profile, setProfile] = useState<SceneProfile>(stored);
  const [saved, setSaved] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset local state when the node changes (prevents cross-node data bleed)
  useEffect(() => {
    setProfile(
      node.content?.kind === "scene" ? node.content.profile : EMPTY_PROFILE,
    );
    setSaved(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [node.id]);

  function commit(next: SceneProfile) {
    setProfile(next);
    setSaved(false);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      onContentChange({ kind: "scene", profile: next });
      setSaved(true);
    }, 400);
  }

  function updateField<K extends keyof SceneProfile>(
    key: K,
    value: SceneProfile[K],
  ) {
    commit({ ...profile, [key]: value });
  }

  function handleUploadClick() {
    fileInputRef.current?.click();
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUri = typeof reader.result === "string" ? reader.result : "";
      if (dataUri) {
        updateField("referenceImages", [...profile.referenceImages, dataUri]);
      }
    };
    reader.readAsDataURL(file);
    // allow re-uploading the same file
    e.target.value = "";
  }

  function handleRemoveImage(index: number) {
    const next = profile.referenceImages.filter((_, i) => i !== index);
    updateField("referenceImages", next);
  }

  // Clear pending timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <div className="flex flex-col gap-3 p-4">
      {/* location */}
      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-semibold text-ink-muted">地点</label>
        <input
          type="text"
          className={`${inputClass} px-2.5 py-2`}
          placeholder="描述场景地点…"
          value={profile.location}
          onChange={(e) => updateField("location", e.target.value)}
        />
      </div>

      {/* lighting + time of day */}
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-semibold text-ink-muted">光照</label>
          <Select value={profile.lighting} onValueChange={(next) => { if (next) updateField("lighting", next as SceneProfile["lighting"]); }}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {LIGHTING_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-semibold text-ink-muted">时段</label>
          <Select value={profile.timeOfDay} onValueChange={(next) => { if (next) updateField("timeOfDay", next as SceneProfile["timeOfDay"]); }}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {TIME_OF_DAY_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* mood */}
      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-semibold text-ink-muted">氛围描述</label>
        <textarea
          className={`${inputClass} min-h-[64px] resize-y px-2.5 py-2`}
          placeholder="描述场景的氛围与情绪…"
          value={profile.mood}
          onChange={(e) => updateField("mood", e.target.value)}
        />
      </div>

      {/* reference images */}
      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-semibold text-ink-muted">参考图</label>
        {profile.referenceImages.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {profile.referenceImages.map((img, i) => (
              <div
                key={i}
                className="relative h-16 w-16 overflow-hidden rounded-md border border-line-soft bg-surface-deep"
              >
                <img
                  src={img}
                  alt={`参考图 ${i + 1}`}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  className="absolute right-0 top-0 grid size-4 place-items-center bg-black/70 text-[10px] text-white hover:bg-black"
                  onClick={() => handleRemoveImage(i)}
                  aria-label={`移除参考图 ${i + 1}`}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        ) : null}
        <Button
          type="button"
          variant="outline" className="self-start h-auto rounded-md border-line px-3 py-1.5 text-xs text-ink-muted hover:bg-surface-hover hover:text-ink"
          onClick={handleUploadClick}
        >
          上传参考图
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>

      {/* footer */}
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-ink-floor">
          {saved ? "已自动保存" : "编辑中…"}
        </span>
        <button
          type="button"
          className="rounded-md bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground transition hover:bg-surface-hover"
          onClick={() => {
            if (timerRef.current) clearTimeout(timerRef.current);
            onContentChange({ kind: "scene", profile });
            setSaved(true);
          }}
        >
          保存场景
        </button>
      </div>
    </div>
  );
}
