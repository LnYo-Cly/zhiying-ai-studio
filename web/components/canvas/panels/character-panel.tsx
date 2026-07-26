"use client";

import { useEffect, useRef, useState } from "react";
import type {
  WorkflowNode,
  NodeContent,
  CharacterProfile,
} from "@/lib/zhiying/workflow-model";

export interface CharacterPanelProps {
  node: WorkflowNode;
  onContentChange: (content: NodeContent) => void;
}

const inputClass =
  "w-full bg-[#202225] border border-[#303237] rounded-md text-xs text-[#e0e1e4] focus:border-[#565b64] outline-none";

const EMPTY_PROFILE: CharacterProfile = {
  name: "",
  appearance: "",
  personality: "",
  voiceRef: "",
  referenceImages: [],
};

export function CharacterPanel({ node, onContentChange }: CharacterPanelProps) {
  const stored =
    node.content?.kind === "character" ? node.content.profile : EMPTY_PROFILE;

  const [profile, setProfile] = useState<CharacterProfile>(stored);
  const [saved, setSaved] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset local state when the node changes (prevents cross-node data bleed)
  useEffect(() => {
    setProfile(
      node.content?.kind === "character"
        ? node.content.profile
        : EMPTY_PROFILE,
    );
    setSaved(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id]);

  function commit(next: CharacterProfile) {
    setProfile(next);
    setSaved(false);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      onContentChange({ kind: "character", profile: next });
      setSaved(true);
    }, 400);
  }

  function updateField<K extends keyof CharacterProfile>(
    key: K,
    value: CharacterProfile[K],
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
      {/* name */}
      <div className="flex flex-col gap-1">
        <label className="text-[10px] font-semibold text-[#9ca0a8]">角色名称</label>
        <input
          type="text"
          className={`${inputClass} px-2.5 py-2`}
          placeholder="为角色命名…"
          value={profile.name}
          onChange={(e) => updateField("name", e.target.value)}
        />
      </div>

      {/* appearance */}
      <div className="flex flex-col gap-1">
        <label className="text-[10px] font-semibold text-[#9ca0a8]">外貌描述</label>
        <textarea
          className={`${inputClass} min-h-[64px] resize-y px-2.5 py-2`}
          placeholder="描述角色的外貌、服饰、发型等…"
          value={profile.appearance}
          onChange={(e) => updateField("appearance", e.target.value)}
        />
      </div>

      {/* personality */}
      <div className="flex flex-col gap-1">
        <label className="text-[10px] font-semibold text-[#9ca0a8]">性格特征</label>
        <textarea
          className={`${inputClass} min-h-[64px] resize-y px-2.5 py-2`}
          placeholder="描述角色的性格、语言风格等…"
          value={profile.personality}
          onChange={(e) => updateField("personality", e.target.value)}
        />
      </div>

      {/* voice ref */}
      <div className="flex flex-col gap-1">
        <label className="text-[10px] font-semibold text-[#9ca0a8]">音色参考</label>
        <input
          type="text"
          className={`${inputClass} px-2.5 py-2`}
          placeholder="音色名称或参考链接…"
          value={profile.voiceRef}
          onChange={(e) => updateField("voiceRef", e.target.value)}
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
            onContentChange({ kind: "character", profile });
            setSaved(true);
          }}
        >
          保存角色
        </button>
      </div>
    </div>
  );
}
