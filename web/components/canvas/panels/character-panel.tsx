"use client";

import { useEffect, useRef, useState } from "react";
import { ImageIcon, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type {
  WorkflowNode,
  NodeContent,
  CharacterProfile,
} from "@/lib/zhiying/workflow-model";
import {
  CHARACTER_STUDIO_EVENT,
  CharacterStudioDialog,
  consumeCharacterStudioRequest,
} from "@/components/canvas/character-studio/character-studio-dialog";
import { resolveAssetDeliveryUrls } from "@/lib/zhiying/canvas-media-persist";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";
import { hasBackendProject } from "@/components/canvas/character-studio/use-character-studio";
import { voiceBindingLabel } from "@/lib/zhiying/character-studio";

export interface CharacterPanelProps {
  node: WorkflowNode;
  /** 项目上下文（造型工作室的生成/资产/音色链路；缺省 = 离线草稿）。 */
  projectId?: string;
  onContentChange: (content: NodeContent) => void;
}

const inputClass =
  "w-full bg-surface-node border border-line-soft rounded-md text-xs text-ink-soft focus:border-line-strong outline-none";

const EMPTY_PROFILE: CharacterProfile = {
  name: "",
  appearance: "",
  personality: "",
  voiceRef: "",
  referenceImages: [],
};

export function CharacterPanel({ node, projectId, onContentChange }: CharacterPanelProps) {
  const stored =
    node.content?.kind === "character" ? node.content.profile : EMPTY_PROFILE;

  const [profile, setProfile] = useState<CharacterProfile>(stored);
  const [saved, setSaved] = useState(true);
  const [studioOpen, setStudioOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(stored.previewUrl ?? "");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reset local state when the node changes (prevents cross-node data bleed)
  useEffect(() => {
    const next =
      node.content?.kind === "character"
        ? node.content.profile
        : EMPTY_PROFILE;
    setProfile(next);
    setPreviewUrl(next.previewUrl ?? "");
    setSaved(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [node.id]);

  // rehydrate 等外部路径刷新 content.profile.previewUrl 时同步到本地封面态。
  useEffect(() => {
    if (stored.previewUrl) setPreviewUrl(stored.previewUrl);
  }, [stored.previewUrl]);

  // 设定图 URL 失效时按 previewAssetId 重签（重开抽屉/过期场景兜底）。
  useEffect(() => {
    if (!projectId || !hasBackendProject(projectId)) return;
    const assetId = profile.previewAssetId;
    if (!assetId || previewUrl) return;
    let alive = true;
    void resolveAssetDeliveryUrls(projectId, [assetId]).then(([url]) => {
      if (alive && url) setPreviewUrl(url);
    });
    return () => { alive = false; };
  }, [projectId, profile.previewAssetId, previewUrl]);

  // 右键菜单「造型工作室」：本面板已在详情抽屉里时直接响应事件；菜单先到、面板后到时消费挂起信标。
  useEffect(() => {
    if (consumeCharacterStudioRequest(node.id)) setStudioOpen(true);
    const onRequest = (event: Event) => {
      if ((event as CustomEvent<{ nodeId?: string }>).detail?.nodeId === node.id) setStudioOpen(true);
    };
    window.addEventListener(CHARACTER_STUDIO_EVENT, onRequest);
    return () => window.removeEventListener(CHARACTER_STUDIO_EVENT, onRequest);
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
      {/* 造型工作室入口 + 设定图封面 */}
      <div className="flex items-stretch gap-3">
        <button
          type="button"
          className="relative h-24 w-20 shrink-0 overflow-hidden rounded-md border border-line-soft bg-surface-deep"
          onClick={() => setStudioOpen(true)}
          title="打开造型工作室"
          aria-label="打开造型工作室"
          data-character-cover
        >
          {previewUrl ? (
            <DeliveryImage src={previewUrl} assetId={profile.previewAssetId} projectId={projectId} alt={`${profile.name || node.title} 设定图`} className="size-full object-cover" />
          ) : (
            <span className="grid size-full place-items-center text-ink-floor"><ImageIcon className="size-5" /></span>
          )}
        </button>
        <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
          <p className="text-[11px] leading-4 text-ink-floor">
            {profile.characterAssetId ? "已沉淀为角色资产，可跨场景复用" : "参数化造型 → 设定图预览 → 角色资产"}
          </p>
          <Button
            type="button"
            variant="outline"
            className="h-auto gap-1 self-start rounded-md border-line px-3 py-1.5 text-xs font-bold text-ink hover:bg-surface-hover"
            onClick={() => setStudioOpen(true)}
            data-open-character-studio
          >
            <Sparkles className="size-3.5" />
            造型工作室
          </Button>
        </div>
      </div>

      {/* name */}
      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-semibold text-ink-muted">角色名称</label>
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
        <label className="text-[11px] font-semibold text-ink-muted">外貌描述</label>
        <textarea
          className={`${inputClass} min-h-[64px] resize-y px-2.5 py-2`}
          placeholder="描述角色的外貌、服饰、发型等…"
          value={profile.appearance}
          onChange={(e) => updateField("appearance", e.target.value)}
        />
      </div>

      {/* personality */}
      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-semibold text-ink-muted">性格特征</label>
        <textarea
          className={`${inputClass} min-h-[64px] resize-y px-2.5 py-2`}
          placeholder="描述角色的性格、语言风格等…"
          value={profile.personality}
          onChange={(e) => updateField("personality", e.target.value)}
        />
      </div>

      {/* voice ref */}
      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-semibold text-ink-muted">音色参考</label>
        <input
          type="text"
          className={`${inputClass} px-2.5 py-2`}
          placeholder="音色名称或参考链接…"
          value={profile.voiceRef}
          onChange={(e) => updateField("voiceRef", e.target.value)}
        />
        {profile.voice ? (
          <p className="text-[10px] text-ink-floor">已绑定：{voiceBindingLabel(profile.voice)}（台词配音将使用此音色）</p>
        ) : null}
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
            onContentChange({ kind: "character", profile });
            setSaved(true);
          }}
        >
          保存角色
        </button>
      </div>

      {studioOpen ? (
        <CharacterStudioDialog
          node={node}
          projectId={projectId}
          onContentChange={(content) => {
            onContentChange(content);
            if (content.kind === "character") {
              setProfile(content.profile);
              setPreviewUrl(content.profile.previewUrl ?? "");
            }
            setSaved(true);
          }}
          onClose={() => setStudioOpen(false)}
        />
      ) : null}
    </div>
  );
}
