"use client";

import { useEffect, useRef, useState } from "react";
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
  "w-full bg-[#202225] border border-[#303237] rounded-md text-xs text-[#e0e1e4] focus:border-[#565b64] outline-none";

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        <label className="text-[10px] font-semibold text-[#9ca0a8]">地点</label>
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
          <label className="text-[10px] font-semibold text-[#9ca0a8]">光照</label>
          <select
            className={`${inputClass} px-2.5 py-1.5`}
            value={profile.lighting}
            onChange={(e) =>
              updateField("lighting", e.target.value as SceneProfile["lighting"])
            }
          >
            {LIGHTING_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[10px] font-semibold text-[#9ca0a8]">时段</label>
          <select
            className={`${inputClass} px-2.5 py-1.5`}
            value={profile.timeOfDay}
            onChange={(e) =>
              updateField(
                "timeOfDay",
                e.target.value as SceneProfile["timeOfDay"],
              )
            }
          >
            {TIME_OF_DAY_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* mood */}
      <div className="flex flex-col gap-1">
        <label className="text-[10px] font-semibold text-[#9ca0a8]">氛围描述</label>
        <textarea
          className={`${inputClass} min-h-[64px] resize-y px-2.5 py-2`}
          placeholder="描述场景的氛围与情绪…"
          value={profile.mood}
          onChange={(e) => updateField("mood", e.target.value)}
        />
      </div>

      {/* reference images */}
      <div className="flex flex-col gap-1.5">
        <label className="text-[10px] font-semibold text-[#9ca0a8]">参考图</label>
        {profile.referenceImages.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {profile.referenceImages.map((img, i) => (
              <div
                key={i}
                className="relative h-16 w-16 overflow-hidden rounded-md border border-[#303237] bg-[#191b1e]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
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
        <button
          type="button"
          className="self-start rounded-md border border-[#35383e] px-3 py-1.5 text-xs text-[#858a93] transition hover:bg-[#2a2c30] hover:text-white"
          onClick={handleUploadClick}
        >
          上传参考图
        </button>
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
        <span className="text-[10px] font-semibold text-[#6b7079]">
          {saved ? "已自动保存" : "编辑中…"}
        </span>
        <button
          type="button"
          className="rounded-md bg-[#f1f1f2] px-3 py-1.5 text-xs font-bold text-[#18191b] transition hover:bg-white"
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
