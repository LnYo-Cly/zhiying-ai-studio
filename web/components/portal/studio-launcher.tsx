"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { ArrowUp, Box, Check, ChevronRight, Image as ImageIcon, Plus, Search, WandSparkles } from "lucide-react";
import { modelOptions } from "./portal-data";
import type { CreationSkill } from "./portal-api";

type MenuKey = "model" | "skill" | null;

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
  const [menu, setMenu] = useState<MenuKey>(null);
  const [showAllSkills, setShowAllSkills] = useState(false);
  const [skillQuery, setSkillQuery] = useState("");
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
        className="relative mx-auto flex w-full max-w-[720px] min-h-[114px] flex-col gap-2 rounded-[20px] border border-line-strong bg-surface-input px-2 pb-2 pt-3 shadow-[0_16px_24px_-8px_rgba(0,0,0,0.06),0_4px_8px_-4px_rgba(0,0,0,0.04)]"
      >
        <form
          className="flex min-h-[46px] w-full flex-1 flex-col gap-2"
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
            <div className="scrollbar-none min-w-0 w-full flex-1 overflow-y-auto overflow-x-hidden overscroll-auto px-1 max-h-[min(45vh,15rem)] min-h-[44px]">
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
                onInput={handleInput}
                onKeyDown={handleKeyDown}
                className={`max-w-full min-h-0 w-full cursor-text whitespace-pre-wrap rounded-lg px-0 pb-2 text-left text-[14px] leading-6 text-ink outline-none empty:before:text-[#919191] empty:before:content-[attr(data-placeholder)] ${enabled ? "" : "cursor-not-allowed opacity-55"}`}
              />
            </div>
          </div>
          <div className="grid w-full grid-rows-[1fr] opacity-100">
            <div className="flex min-h-0 items-center gap-1 overflow-hidden">
              <div className="flex min-h-0 items-center gap-1 overflow-hidden text-[#919191]">
                {onAttachmentChange ? <ComposerIconButton label="添加附件" onClick={() => attachmentInputRef.current?.click()}><Plus className="size-4" strokeWidth={1.7} /></ComposerIconButton> : null}
                <ToolAnchor expanded={menu === "model"} popover={menu === "model" ? <ModelPopover placement="below" model={model} onModelChange={(value) => { onModelChange(value); setMenu(null); }} /> : null}><ComposerIconButton label="选择模型" active={menu === "model"} onClick={() => setMenu(menu === "model" ? null : "model")}><Box className="size-4" strokeWidth={1.7} /></ComposerIconButton></ToolAnchor>
                <ToolAnchor expanded={menu === "skill"} popover={menu === "skill" ? <SkillPopover placement="below" skills={filteredSkills} query={skillQuery} onQueryChange={setSkillQuery} onSkillClick={insertSkill} /> : null}><ComposerIconButton label="Skill" active={menu === "skill"} onClick={() => setMenu(menu === "skill" ? null : "skill")}><WandSparkles className="size-4" strokeWidth={1.7} /></ComposerIconButton></ToolAnchor>
              </div>
              <button type="submit" disabled={!canSubmit} aria-label="发送" title={canSubmit ? "发送" : "请输入创作内容"} className="ml-auto grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--brand)] text-[var(--brand-foreground)] transition-[background-color,opacity,transform] duration-150 hover:bg-[var(--brand)]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] active:scale-[0.96] disabled:cursor-not-allowed disabled:bg-white/[0.1] disabled:text-white/40 sm:size-8"><ArrowUp className="size-3" strokeWidth={2} /></button>
            </div>
          </div>
        </form>
      </section>

      <div id="quick-skills" className="mx-auto flex max-w-[860px] flex-wrap justify-center gap-2 px-1 pt-5" aria-label="快捷 Skill">
        {visibleSkills.map((skill) => <SkillPill key={skill.id} skill={skill} onClick={() => insertSkill(skill)} />)}
        <button type="button" onClick={() => setShowAllSkills((current) => !current)} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-line-strong bg-surface-input px-3.5 text-[14px] leading-none text-ink transition-colors duration-150 hover:bg-[#363636] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:h-10 sm:min-h-0"><span>{showAllSkills ? "收起Skill" : "全部Skill"}</span><ChevronRight className="size-4" /></button>
      </div>
    </div>
  );
}

function ComposerIconButton({ children, label, active, onClick }: { children: ReactNode; label: string; active?: boolean; onClick: () => void }) {
  return <button type="button" aria-label={label} aria-pressed={active} onPointerDown={(event) => event.preventDefault()} onClick={onClick} className={`pointer-events-auto grid size-11 place-items-center rounded-lg text-[#919191] transition-colors duration-150 hover:bg-[#363636] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 sm:size-8 ${active ? "bg-[#363636] text-ink" : ""}`}>{children}</button>;
}

function ToolAnchor({ children, popover, expanded }: { children: ReactNode; popover: ReactNode; expanded: boolean }) {
  return <div className="relative flex shrink-0" aria-haspopup="dialog" aria-expanded={expanded}>{children}{popover}</div>;
}

function ModelPopover({ placement, model, onModelChange }: { placement: "above" | "below"; model: string; onModelChange: (value: string) => void }) {
  return <div role="dialog" aria-label="选择模型" className={`absolute ${placement === "below" ? "top-[calc(100%+8px)]" : "bottom-[calc(100%+8px)]"} left-1/2 z-[1100] flex h-[384px] w-[min(370px,calc(100vw-32px))] -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-white/[0.12] bg-surface-app p-4 text-ink shadow-[0_4px_10px_rgba(0,0,0,0.1)]`}>
    <h2 className="shrink-0 text-[16px] font-medium leading-none">选择模型</h2>
    <div className="min-h-0 flex-1 overflow-y-auto pt-4">
      <p className="sticky top-0 z-[1] bg-surface-app pb-3 pt-0.5 text-[11px] leading-none text-white/45">生成模型</p>
      <div className="flex flex-col gap-0.5">{modelOptions.map((option) => <button key={option.id} type="button" aria-label={`添加模型 ${option.label}`} onClick={() => onModelChange(option.id)} className="group flex h-[57px] w-full items-center gap-2 rounded-xl px-2 py-2 text-left transition-colors duration-200 hover:bg-white/[0.08]"><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.08]"><Box className="size-[18px] text-white/70" strokeWidth={1.6} /></span><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium leading-tight">{option.label}</span><span className="mt-0.5 block line-clamp-2 text-[11px] leading-snug text-white/45">{option.id === "auto" ? "根据创作意图选择合适的模型" : "当前可用的生成模型"}</span></span><span className={`flex size-4 shrink-0 items-center justify-center rounded-full border ${model === option.id ? "border-[#f7f7f7] text-ink" : "border-[#525252] text-[#d9d9d9]"}`}>{model === option.id ? <Check className="size-2.5" strokeWidth={2.5} /> : <span className="text-[12px] leading-none">+</span>}</span></button>)}</div>
    </div>
  </div>;
}

function SkillPopover({ placement, skills, query, onQueryChange, onSkillClick }: { placement: "above" | "below"; skills: CreationSkill[]; query: string; onQueryChange: (value: string) => void; onSkillClick: (skill: CreationSkill) => void }) {
  return <div role="dialog" aria-label="Skill" className={`absolute ${placement === "below" ? "top-[calc(100%+8px)]" : "bottom-[calc(100%+8px)]"} left-1/2 z-[1100] flex h-[400px] w-[min(450px,calc(100vw-32px))] -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-line-strong bg-surface-app text-ink shadow-[0_4px_10px_rgba(0,0,0,0.1)]`}>
    <div className="flex h-11 shrink-0 items-center gap-2 px-3 py-3"><span className="min-w-0 flex-1 text-[13px] font-medium leading-5">Skill</span></div>
    <div className="flex h-8 shrink-0 items-center gap-2 px-3 pb-1"><span className="min-w-0 flex-1 text-[12px] font-medium leading-[18px] text-white/70">通用</span><label className="flex h-7 w-[212px] shrink-0 items-center gap-0.5 rounded-lg bg-white/[0.06] pl-1 pr-2"><Search className="ml-1 size-3.5 text-white/40" /><input value={query} onChange={(event) => onQueryChange(event.target.value)} aria-label="搜索 Skill" placeholder="搜索 Skill" className="min-w-0 flex-1 bg-transparent text-[12px] leading-none outline-none placeholder:text-white/40" /></label></div>
    <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5">{skills.map((skill) => <div key={skill.id} role="button" tabIndex={0} aria-label={`添加 ${skill.name}`} onClick={() => onSkillClick(skill)} onKeyDown={(event) => { if (event.key === "Enter") onSkillClick(skill); }} className="group flex h-16 cursor-pointer items-center gap-3 rounded-lg px-3 py-3 transition-colors hover:bg-white/10"><SkillThumbnail skill={skill} small /><div className="min-w-0 flex-1"><div className="flex min-w-0 items-center gap-1"><span className="max-w-[230px] truncate text-[13px] font-medium leading-5">{skill.name}</span>{skill.category ? <span className="max-w-[180px] truncate rounded bg-white/10 px-2 text-[11px] leading-5 text-white/60">{skill.category}</span> : null}</div><p className="mt-1.5 truncate text-[12px] leading-none text-white/40">{skill.description ?? ""}</p></div></div>)}</div>
  </div>;
}

function SkillPill({ skill, onClick }: { skill: CreationSkill; onClick: () => void }) {
  return <button type="button" disabled={!skill.available} aria-label={`使用 Skill ${skill.name}`} onClick={onClick} className="inline-flex min-h-11 max-w-[220px] items-center gap-2 rounded-full border border-line-strong bg-surface-input py-1 pl-1.5 pr-3.5 text-[14px] leading-[21px] text-ink transition-colors duration-150 hover:bg-[#363636] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-35 sm:h-10 sm:min-h-0"><SkillThumbnail skill={skill} /><span className="truncate">{skill.name}</span></button>;
}

function SkillThumbnail({ skill, small = false }: { skill: CreationSkill; small?: boolean }) {
  const iconUrl = skill.iconAssetId && (skill.iconAssetId.startsWith("http") || skill.iconAssetId.startsWith("/"))
    ? skill.iconAssetId
    : null;
  if (iconUrl) return <img src={iconUrl} alt="" className={small ? "size-7 shrink-0 rounded-[7px] border border-white/10 object-cover" : "h-7 w-12 shrink-0 rounded-[14px] border border-line-strong object-cover"} />;
  return <span className={`grid shrink-0 place-items-center border border-line-strong bg-white/[0.06] text-white/70 ${small ? "size-7 rounded-[7px]" : "h-7 w-12 rounded-[14px]"}`}><ImageIcon className={small ? "size-4" : "size-3.5"} strokeWidth={1.5} /></span>;
}

function extractPrompt(editor: HTMLDivElement) {
  const copy = editor.cloneNode(true) as HTMLDivElement;
  copy.querySelectorAll("[data-skill-tag]").forEach((tag) => tag.remove());
  // contentEditable 可能插入 NBSP，规整为普通空格。用 charCode 构造避免在源码里写字面 \u 转义。
  const nbsp = new RegExp(String.fromCharCode(160), "gu");
  return (copy.textContent ?? "").replace(nbsp, " ").trim();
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
    tag.className = "mr-1 inline-flex h-6 max-w-[170px] items-center gap-1 rounded-lg border border-[#525252] bg-[#2d2d2d] px-1.5 align-middle text-[13px] leading-4 text-ink";
    const label = document.createElement("span");
    label.className = "max-w-[130px] truncate";
    label.textContent = skill.name;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.setAttribute("aria-label", `移除 Skill ${skill.name}`);
    // 触控主路径 ≥44px；桌面仍紧凑。
    remove.className = "grid size-11 shrink-0 place-items-center rounded text-white/45 hover:bg-white/10 hover:text-white sm:size-5";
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
