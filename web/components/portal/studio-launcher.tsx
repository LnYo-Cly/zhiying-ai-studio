"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { ArrowUp, Box, Check, ChevronRight, Image as ImageIcon, Plus, RefreshCw, Search, Sparkles, WandSparkles } from "lucide-react";
import { modelOptions } from "./portal-data";
import type { CreationSkill } from "./portal-api";

type MenuKey = "model" | "skill" | "mode" | null;
type Mode = "manual" | "auto";

const modeOptions: Array<{ id: Mode; label: string; description: string }> = [
  { id: "manual", label: "手动模式", description: "Agent 在每次生成前询问" },
  { id: "auto", label: "自动模式", description: "Agent 完全自动生成" },
];

export function StudioLauncher({
  enabled,
  placeholder,
  maxLength,
  prompt,
  model,
  skills,
  selectedSkills = [],
  onPromptChange,
  onModelChange,
  onAttachmentChange,
  onSubmit,
  onSkillClick,
  onSkillRemove,
}: {
  enabled: boolean;
  placeholder: string;
  maxLength: number;
  prompt: string;
  model: string;
  ratio?: string;
  duration?: string;
  skills: CreationSkill[];
  selectedSkills?: CreationSkill[];
  onPromptChange: (value: string) => void;
  onModelChange: (value: string) => void;
  onAttachmentChange?: (files: File[]) => void;
  onRatioChange?: (value: string) => void;
  onDurationChange?: (value: string) => void;
  onSubmit: () => void;
  onSkillClick: (skill: CreationSkill) => void | boolean;
  onSkillRemove?: (skill: CreationSkill) => void;
}) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [focused, setFocused] = useState(false);
  const [menu, setMenu] = useState<MenuKey>(null);
  const [showAllSkills, setShowAllSkills] = useState(false);
  const [mode, setMode] = useState<Mode>("auto");
  const [modality, setModality] = useState<"image" | "video">("image");
  const [skillQuery, setSkillQuery] = useState("");
  const expanded = focused || Boolean(prompt.trim()) || selectedSkills.length > 0 || menu !== null;
  const canSubmit = enabled && (prompt.trim().length > 0 || selectedSkills.length > 0);
  const visibleSkills = showAllSkills ? skills : skills.slice(0, 3);
  const filteredSkills = useMemo(() => {
    const query = skillQuery.trim().toLowerCase();
    return query ? skills.filter((skill) => `${skill.name} ${skill.description ?? ""}`.toLowerCase().includes(query)) : skills;
  }, [skillQuery, skills]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const renderedSkillIds = [...editor.querySelectorAll<HTMLElement>("[data-skill-tag]")].map((tag) => tag.dataset.skillTag ?? "");
    const selectedIds = selectedSkills.map((skill) => skill.id);
    if (renderedSkillIds.join("|") !== selectedIds.join("|")) {
      renderEditorContent(editor, selectedSkills, extractPrompt(editor) || prompt, onSkillRemove, onPromptChange);
      return;
    }
    if (selectedIds.length > 0) return;
    if (editor.textContent !== prompt) editor.textContent = prompt;
  }, [onPromptChange, onSkillRemove, prompt, selectedSkills]);

  useEffect(() => {
    if (!menu) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setMenu(null);
    };
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    window.addEventListener("pointerdown", closeOnOutside);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("pointerdown", closeOnOutside);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [menu]);

  const handleInput = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const next = extractPrompt(editor).slice(0, maxLength);
    onPromptChange(next);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (canSubmit) onSubmit();
    }
  };

  const insertSkill = (skill: CreationSkill) => {
    if (selectedSkills.some((item) => item.id === skill.id)) {
      setMenu(null);
      return;
    }
    if (onSkillClick(skill) === false) return;
    setFocused(true);
    setMenu(null);
    const editor = editorRef.current;
    if (editor) {
      renderEditorContent(editor, [...selectedSkills, skill], extractPrompt(editor) || prompt, onSkillRemove, onPromptChange);
      editor.focus();
    }
  };

  return (
    <div className="w-full" ref={rootRef}>
      <section
        id="composer"
        aria-label="Agent 创作入口"
        data-prompt-box="true"
        className={`relative mx-auto flex w-full flex-col border border-[#363636] bg-[#212121] shadow-[0_16px_24px_-8px_rgba(0,0,0,0.06),0_4px_8px_-4px_rgba(0,0,0,0.04)] transition-[max-width,min-height,height,gap,border-radius,padding] duration-300 ease-out ${expanded ? "max-w-[720px] min-h-[114px] gap-2 rounded-[20px] px-2 pb-2 pt-3" : "min-h-0 max-w-[680px] cursor-text gap-0 rounded-[20px] px-3 py-2.5"}`}
      >
        <form
          className={`flex min-h-[46px] w-full flex-1 flex-col transition-[gap] duration-300 ease-out ${expanded ? "gap-2" : "gap-0"}`}
          onSubmit={(event: FormEvent) => { event.preventDefault(); if (canSubmit) onSubmit(); }}
        >
            <div data-pc-row="true" className="flex min-h-[46px] w-full flex-1">
            <input
              ref={attachmentInputRef}
              type="file"
              accept="image/*,video/*,audio/*,.pdf,.txt,.md,.markdown,.doc,.docx,application/pdf,text/plain,text/markdown,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              multiple
              tabIndex={-1}
              aria-hidden="true"
              className="absolute left-0 top-0 h-px w-px overflow-hidden border-0 p-0 opacity-0"
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                const files = Array.from(event.target.files ?? []);
                onAttachmentChange?.(files);
                event.target.value = "";
              }}
            />
            <span aria-hidden="true" className={`flex h-8 shrink-0 items-center justify-center self-center overflow-hidden text-[#919191] transition-[width,opacity] duration-300 ${expanded ? "w-0 opacity-0" : "w-8 opacity-100"}`}><Plus className="size-4" strokeWidth={1.7} /></span>
            <div className={`scrollbar-none min-w-0 w-full flex-1 overflow-y-auto overflow-x-hidden overscroll-auto px-1 transition-[max-height,min-height,padding] duration-300 ease-out ${expanded ? "max-h-[min(45vh,15rem)] min-h-[44px]" : "max-h-[46px] min-h-0 py-[11px]"}`}>
              <div
                ref={editorRef}
                data-pc-editor="true"
                role="textbox"
                aria-label={placeholder}
                aria-multiline="true"
                aria-disabled={!enabled}
                contentEditable={enabled}
                suppressContentEditableWarning
                data-placeholder={placeholder}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onInput={handleInput}
                onKeyDown={handleKeyDown}
                className={`max-w-full min-h-0 w-full cursor-text whitespace-pre-wrap rounded-lg px-0 text-left text-[14px] leading-6 text-[#f7f7f7] outline-none empty:before:text-[#919191] empty:before:content-[attr(data-placeholder)] ${expanded ? "pb-2" : ""} ${enabled ? "" : "cursor-not-allowed opacity-55"}`}
              />
            </div>
            <span aria-hidden="true" className={`flex h-8 shrink-0 items-center justify-center self-center overflow-hidden rounded-full bg-[var(--brand)] text-[var(--brand-foreground)] transition-[width,opacity] duration-300 ${expanded ? "w-0 opacity-0" : "w-8 opacity-100"}`}><ArrowUp className="size-3" strokeWidth={2} /></span>
          </div>
          <div className={`grid w-full transition-[grid-template-rows,opacity] duration-300 ease-out ${expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
          <div className={`flex min-h-0 items-center gap-1 overflow-hidden ${expanded ? "" : "pointer-events-none"}`}>
            <div className="flex min-h-0 items-center gap-1 overflow-hidden text-[#919191]">
              <ComposerIconButton label="添加附件" onClick={() => attachmentInputRef.current?.click()}><Plus className="size-4" strokeWidth={1.7} /></ComposerIconButton>
              <ToolAnchor expanded={menu === "model"} popover={menu === "model" ? <ModelPopover placement="below" model={model} modality={modality} onModalityChange={setModality} onModelChange={(value) => { onModelChange(value); setMenu(null); }} /> : null}><ComposerIconButton label="选择模型" active={menu === "model"} onClick={() => setMenu(menu === "model" ? null : "model")}><Box className="size-4" strokeWidth={1.7} /></ComposerIconButton></ToolAnchor>
              <ToolAnchor expanded={menu === "skill"} popover={menu === "skill" ? <SkillPopover placement="below" skills={filteredSkills} query={skillQuery} onQueryChange={setSkillQuery} onSkillClick={insertSkill} /> : null}><ComposerIconButton label="Skill" active={menu === "skill"} onClick={() => setMenu(menu === "skill" ? null : "skill")}><WandSparkles className="size-4" strokeWidth={1.7} /></ComposerIconButton></ToolAnchor>
              <ToolAnchor expanded={menu === "mode"} popover={menu === "mode" ? <ModePopover mode={mode} onChange={(next) => { setMode(next); setMenu(null); }} /> : null}><ComposerIconButton label="生成模式" active={menu === "mode"} onClick={() => setMenu(menu === "mode" ? null : "mode")}><RefreshCw className="size-4" strokeWidth={1.7} /></ComposerIconButton></ToolAnchor>
            </div>
            <button type="submit" disabled={!canSubmit} aria-label="Send" title={canSubmit ? "发送" : "请输入创作内容"} className="ml-auto grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--brand)] text-[var(--brand-foreground)] transition-[background-color,opacity,transform] duration-150 hover:bg-[var(--brand)]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] active:scale-[0.96] disabled:cursor-not-allowed disabled:bg-white/[0.1] disabled:text-white/40"><ArrowUp className="size-3" strokeWidth={2} /></button>
          </div>
          </div>
        </form>
      </section>

      <div id="skills" className="mx-auto flex max-w-[860px] flex-wrap justify-center gap-2 px-1 pt-5" aria-label="快捷 Skill">
        {visibleSkills.map((skill) => <SkillPill key={skill.id} skill={skill} onClick={() => insertSkill(skill)} />)}
        <button type="button" onClick={() => setShowAllSkills((current) => !current)} className="inline-flex h-10 shrink-0 items-center gap-1 rounded-full border border-[#363636] bg-[#212121] px-3.5 text-[14px] leading-none text-[#f7f7f7] transition-colors duration-150 hover:bg-[#363636] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"><span>{showAllSkills ? "收起Skill" : "全部Skill"}</span><ChevronRight className="size-4" /></button>
      </div>
    </div>
  );
}

function ComposerIconButton({ children, label, active, onClick }: { children: ReactNode; label: string; active?: boolean; onClick: () => void }) {
  return <button type="button" aria-label={label} aria-pressed={active} onPointerDown={(event) => event.preventDefault()} onClick={onClick} className={`pointer-events-auto grid size-8 place-items-center rounded-lg text-[#919191] transition-colors duration-150 hover:bg-[#363636] hover:text-[#f7f7f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${active ? "bg-[#363636] text-[#f7f7f7]" : ""}`}>{children}</button>;
}

function ToolAnchor({ children, popover, expanded }: { children: ReactNode; popover: ReactNode; expanded: boolean }) {
  return <div className="relative flex shrink-0" aria-haspopup="dialog" aria-expanded={expanded}>{children}{popover}</div>;
}

function ModelPopover({ placement, model, modality, onModalityChange, onModelChange }: { placement: "above" | "below"; model: string; modality: "image" | "video"; onModalityChange: (value: "image" | "video") => void; onModelChange: (value: string) => void }) {
  return <div role="dialog" aria-label="选择模型" className={`absolute ${placement === "below" ? "top-[calc(100%+8px)]" : "bottom-[calc(100%+8px)]"} left-1/2 z-[1100] flex h-[384px] w-[min(370px,calc(100vw-32px))] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#171717] p-4 text-[#f7f7f7] shadow-[0_4px_10px_rgba(0,0,0,0.1)]`}>
    <h2 className="shrink-0 text-[16px] font-medium leading-none">选择模型</h2>
    <div className="my-4 flex h-9 shrink-0 rounded-lg bg-white/[0.06] p-0.5">
      {(["image", "video"] as const).map((value) => <button key={value} type="button" onClick={() => onModalityChange(value)} className={`flex h-8 flex-1 items-center justify-center rounded-md text-[13px] transition-colors ${modality === value ? "bg-white/[0.14] text-[#f7f7f7]" : "text-white/45 hover:text-white/70"}`}>{value === "image" ? "图片" : "视频"}</button>)}
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <p className="sticky top-0 z-[1] bg-[#171717] pb-3 pt-0.5 text-[11px] leading-none text-white/45">{modality === "image" ? "图片" : "视频"}</p>
      <div className="flex flex-col gap-0.5">{modelOptions.map((option) => <button key={option.id} type="button" aria-label={`添加模型 ${option.label}`} onClick={() => onModelChange(option.id)} className="group flex h-[57px] w-full items-center gap-2 rounded-xl px-2 py-2 text-left transition-colors duration-200 hover:bg-white/[0.08]"><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.08]"><Box className="size-[18px] text-white/70" strokeWidth={1.6} /></span><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium leading-tight">{option.label}</span><span className="mt-0.5 block line-clamp-2 text-[11px] leading-snug text-white/45">{option.id === "auto" ? "根据创作意图选择合适的模型" : "当前可用的生成模型"}</span></span><span className={`flex size-4 shrink-0 items-center justify-center rounded-full border ${model === option.id ? "border-[#f7f7f7] text-[#f7f7f7]" : "border-[#525252] text-[#d9d9d9]"}`}>{model === option.id ? <Check className="size-2.5" strokeWidth={2.5} /> : <span className="text-[12px] leading-none">+</span>}</span></button>)}</div>
    </div>
  </div>;
}

function ModePopover({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  return <div role="dialog" aria-label="生成模式" className="absolute bottom-[calc(100%+8px)] left-1/2 z-[1100] w-[240px] -translate-x-1/2 overflow-hidden rounded-2xl border border-white/[0.12] bg-[#171717] p-1 text-[#f7f7f7] shadow-[0_4px_10px_rgba(0,0,0,0.1)]">{modeOptions.map((option) => <button key={option.id} type="button" aria-pressed={mode === option.id} onClick={() => onChange(option.id)} className="flex h-[52px] w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left transition-colors duration-200 hover:bg-white/[0.08]"><span className="shrink-0 text-white/80">{option.id === "manual" ? <Sparkles className="size-4" /> : <RefreshCw className="size-4" />}</span><span className="min-w-0 flex-1"><span className="block text-[13px] leading-5">{option.label}</span><span className="block text-[12px] leading-5 text-[#919191]">{option.description}</span></span><span className="flex size-5 shrink-0 items-center justify-center">{mode === option.id ? <Check className="size-3.5" /> : null}</span></button>)}</div>;
}

function SkillPopover({ placement, skills, query, onQueryChange, onSkillClick }: { placement: "above" | "below"; skills: CreationSkill[]; query: string; onQueryChange: (value: string) => void; onSkillClick: (skill: CreationSkill) => void }) {
  return <div role="dialog" aria-label="Skill" className={`absolute ${placement === "below" ? "top-[calc(100%+8px)]" : "bottom-[calc(100%+8px)]"} left-1/2 z-[1100] flex h-[400px] w-[min(450px,calc(100vw-32px))] -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-[#363636] bg-[#171717] text-[#f7f7f7] shadow-[0_4px_10px_rgba(0,0,0,0.1)]`}>
    <div className="flex h-11 shrink-0 items-center gap-2 px-3 py-3"><span className="min-w-0 flex-1 text-[13px] font-medium leading-5">Skill</span><button type="button" className="flex h-6 items-center gap-1 rounded-lg border border-white/10 px-2 text-[13px] leading-none hover:bg-white/10"><span className="text-[16px] leading-none">+</span>创建</button><button type="button" className="flex h-6 w-[52px] items-center justify-center rounded-lg border border-white/10 text-[13px] leading-none hover:bg-white/10">全部</button></div>
    <div className="flex h-8 shrink-0 items-center gap-2 px-3 pb-1"><div className="flex min-w-0 flex-1 items-center gap-3 px-0.5"><button type="button" className="h-7 text-[12px] font-medium leading-[18px]">通用</button><button type="button" className="h-7 text-[12px] leading-[18px] text-white/40">收藏</button><button type="button" className="h-7 text-[12px] leading-[18px] text-white/40">我的</button></div><label className="flex h-7 w-[212px] shrink-0 items-center gap-0.5 rounded-lg bg-white/[0.06] pl-1 pr-2"><Search className="ml-1 size-3.5 text-white/40" /><input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="搜索 Skill" className="min-w-0 flex-1 bg-transparent text-[12px] leading-none outline-none placeholder:text-white/40" /></label></div>
    <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5">{skills.map((skill) => <div key={skill.id} role="button" tabIndex={0} aria-label={`添加 ${skill.name}`} onClick={() => onSkillClick(skill)} onKeyDown={(event) => { if (event.key === "Enter") onSkillClick(skill); }} className="group relative flex h-16 cursor-pointer items-center gap-3 rounded-lg px-3 py-3 transition-colors hover:bg-white/10"><SkillThumbnail skill={skill} small /><div className="relative min-w-0 flex-1"><div className="flex min-w-0 items-center gap-1"><span className="max-w-[230px] truncate text-[13px] font-medium leading-5">{skill.name}</span>{skill.category ? <span className="max-w-[180px] truncate rounded bg-white/10 px-2 text-[11px] leading-5 text-white/60">{skill.category}</span> : null}</div><p className="mt-1.5 truncate text-[12px] leading-none text-white/40">{skill.description ?? ""}</p><button type="button" onClick={(event) => event.stopPropagation()} className="pointer-events-none absolute right-0 top-0 flex h-6 min-w-[52px] items-center justify-center rounded-lg border border-white/10 bg-[#262626] px-2 text-[13px] leading-none opacity-0 transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100">详情</button></div></div>)}</div>
  </div>;
}

function SkillPill({ skill, onClick }: { skill: CreationSkill; onClick: () => void }) {
  return <button type="button" disabled={!skill.available} aria-label={`使用 Skill ${skill.name}`} onClick={onClick} className="inline-flex h-10 max-w-[220px] items-center gap-2 rounded-full border border-[#363636] bg-[#212121] py-1 pl-1.5 pr-3.5 text-[14px] leading-[21px] text-[#f7f7f7] transition-colors duration-150 hover:bg-[#363636] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-35"><SkillThumbnail skill={skill} /><span className="truncate">{skill.name}</span></button>;
}

function SkillThumbnail({ skill, small = false }: { skill: CreationSkill; small?: boolean }) {
  const iconUrl = skill.iconAssetId && (skill.iconAssetId.startsWith("http") || skill.iconAssetId.startsWith("/"))
    ? skill.iconAssetId
    : null;
  if (iconUrl) return <img src={iconUrl} alt="" className={small ? "size-7 shrink-0 rounded-[7px] border border-white/10 object-cover" : "h-7 w-12 shrink-0 rounded-[14px] border border-[#363636] object-cover"} />;
  return <span className={`grid shrink-0 place-items-center border border-[#363636] bg-white/[0.06] text-white/70 ${small ? "size-7 rounded-[7px]" : "h-7 w-12 rounded-[14px]"}`}><ImageIcon className={small ? "size-4" : "size-3.5"} strokeWidth={1.5} /></span>;
}

function extractPrompt(editor: HTMLDivElement) {
  const copy = editor.cloneNode(true) as HTMLDivElement;
  copy.querySelectorAll("[data-skill-tag]").forEach((tag) => tag.remove());
  return (copy.textContent ?? "").replace(/\u00a0/gu, " ").trim();
}

function renderEditorContent(
  editor: HTMLDivElement,
  skills: CreationSkill[],
  text: string,
  onRemove?: (skill: CreationSkill) => void,
  onPromptChange?: (value: string) => void,
) {
  editor.replaceChildren();
  for (const skill of skills) {
    const tag = document.createElement("span");
    tag.dataset.skillTag = skill.id;
    tag.contentEditable = "false";
    tag.className = "mr-1 inline-flex h-6 max-w-[170px] items-center gap-1 rounded-lg border border-[#525252] bg-[#2d2d2d] px-1.5 align-middle text-[13px] leading-4 text-[#f7f7f7]";
    const label = document.createElement("span");
    label.className = "max-w-[130px] truncate";
    label.textContent = skill.name;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.setAttribute("aria-label", `移除 Skill ${skill.name}`);
    remove.className = "grid size-4 shrink-0 place-items-center rounded text-white/45 hover:bg-white/10 hover:text-white";
    remove.textContent = "×";
    remove.addEventListener("pointerdown", (event) => event.preventDefault());
    remove.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      tag.remove();
      onRemove?.(skill);
      onPromptChange?.(extractPrompt(editor));
    });
    tag.append(label, remove);
    editor.append(tag, document.createTextNode(" "));
  }
  if (text) editor.append(document.createTextNode(text));
}
