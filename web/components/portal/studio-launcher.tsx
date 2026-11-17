"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { ArrowUp, Box, Check, ChevronRight, Image as ImageIcon, Plus, Search, Wand2, WandSparkles } from "lucide-react";
import { modelOptions } from "./portal-data";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { CreationSkill } from "./portal-api";
import dynamic from "next/dynamic";

// 提示词优化浮层：低频面板，打开时才拉 chunk。
const PromptOptimizerOverlay = dynamic(
  () => import("@/components/canvas/prompt-optimizer-overlay").then((m) => m.PromptOptimizerOverlay),
  { ssr: false },
);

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
  const [optimizeOpen, setOptimizeOpen] = useState(false);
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
        className="relative mx-auto flex w-full max-w-[720px] min-h-[114px] flex-col gap-2 rounded-[16px] border border-line-strong bg-surface-input px-2 pb-2 pt-3 shadow-pop"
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
                className={`max-w-full min-h-0 w-full cursor-text whitespace-pre-wrap rounded-lg px-0 pb-2 text-left text-[14px] leading-6 text-ink outline-none empty:before:text-ink-muted empty:before:content-[attr(data-placeholder)] ${enabled ? "" : "cursor-not-allowed opacity-55"}`}
              />
            </div>
          </div>
          <div className="grid w-full grid-rows-[1fr] opacity-100">
            <div className="flex min-h-0 items-center gap-1 overflow-hidden">
              <div className="flex min-h-0 items-center gap-1 overflow-hidden text-ink-muted">
                {onAttachmentChange ? <ComposerIconButton label="添加附件" onClick={() => attachmentInputRef.current?.click()}><Plus className="size-4" strokeWidth={1.7} /></ComposerIconButton> : null}
                <ToolAnchor open={menu === "model"} onOpenChange={(open) => setMenu(open ? "model" : null)} content={<ModelPopover model={model} onModelChange={(value) => { onModelChange(value); setMenu(null); }} />}><ComposerIconButton label="选择模型" active={menu === "model"}><Box className="size-4" strokeWidth={1.7} /></ComposerIconButton></ToolAnchor>
                <ToolAnchor open={menu === "skill"} onOpenChange={(open) => setMenu(open ? "skill" : null)} content={<SkillPopover skills={filteredSkills} query={skillQuery} onQueryChange={setSkillQuery} onSkillClick={insertSkill} />}><ComposerIconButton label="Skill" active={menu === "skill"}><WandSparkles className="size-4" strokeWidth={1.7} /></ComposerIconButton></ToolAnchor>
                <ComposerIconButton label="优化提示词" onClick={() => setOptimizeOpen(true)}><Wand2 className="size-4" strokeWidth={1.7} /></ComposerIconButton>
              </div>
              <button type="submit" disabled={!canSubmit} aria-label="发送" title={canSubmit ? "发送" : "请输入创作内容"} className="ml-auto grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--brand)] text-[var(--brand-foreground)] transition-[background-color,opacity,transform] duration-150 hover:bg-[var(--brand)]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] active:scale-[0.96] disabled:cursor-not-allowed disabled:bg-surface-hover disabled:text-ink-floor sm:size-8"><ArrowUp className="size-3" strokeWidth={2} /></button>
            </div>
          </div>
        </form>
      </section>

      <div id="quick-skills" className="mx-auto flex max-w-[860px] flex-wrap justify-center gap-2 px-1 pt-5" aria-label="快捷 Skill">
        {visibleSkills.map((skill) => <SkillPill key={skill.id} skill={skill} onClick={() => insertSkill(skill)} />)}
        <button type="button" onClick={() => setShowAllSkills((current) => !current)} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-line-strong bg-surface-input px-3.5 text-[14px] leading-none text-ink transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong sm:h-10 sm:min-h-0"><span>{showAllSkills ? "收起Skill" : "全部Skill"}</span><ChevronRight className="size-4" /></button>
      </div>

      {optimizeOpen ? (
        <PromptOptimizerOverlay
          prompt={prompt}
          generationMode="video"
          targetModel={modelOptions.find((option) => option.id === model)?.label}
          onAdopt={onPromptChange}
          onClose={() => setOptimizeOpen(false)}
        />
      ) : null}
    </div>
  );
}

function ComposerIconButton({ children, label, active, onClick }: { children: ReactNode; label: string; active?: boolean; onClick?: () => void }) {
  return <button type="button" aria-label={label} aria-pressed={active} onPointerDown={(event) => event.preventDefault()} onClick={onClick} className={`pointer-events-auto grid size-11 place-items-center rounded-lg text-ink-muted transition-colors duration-150 hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong sm:size-8 ${active ? "bg-surface-hover text-ink" : ""}`}>{children}</button>;
}

/**
 * 受控 Popover 锚：portal 到 body——工具栏 overflow-hidden 会把手搓 absolute
 * 浮层裁成 0 像素（实测模型/Skill 选择功能完全不可见不可点）。
 */
function ToolAnchor({ children, content, open, onOpenChange }: { children: ReactElement; content: ReactNode; open: boolean; onOpenChange: (open: boolean) => void }) {
  // render 模式：trigger 即 ComposerIconButton 本身——避免外层再包一个无名 button
  // （嵌套 button + Popover 触发器无可访问名）。
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger render={children} />
      <PopoverContent side="bottom" align="center" className="w-auto p-1">
        {content}
      </PopoverContent>
    </Popover>
  );
}

function ModelPopover({ model, onModelChange }: { model: string; onModelChange: (value: string) => void }) {
  return <div aria-label="选择模型" className="flex h-[384px] w-[min(370px,calc(100vw-32px))] flex-col overflow-hidden rounded-xl bg-surface-app p-4 text-ink">
    <h2 className="shrink-0 text-[16px] font-medium leading-none">选择模型</h2>
    <div className="min-h-0 flex-1 overflow-y-auto pt-4">
      <p className="sticky top-0 z-[1] bg-surface-app pb-3 pt-0.5 text-[11px] leading-none text-ink-floor">生成模型</p>
      <div className="flex flex-col gap-0.5">{modelOptions.map((option) => <button key={option.id} type="button" aria-label={`添加模型 ${option.label}`} onClick={() => onModelChange(option.id)} className="group flex h-[57px] w-full items-center gap-2 rounded-xl px-2 py-2 text-left transition-colors duration-200 hover:bg-surface-hover"><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-hover/40"><Box className="size-[18px] text-ink-soft" strokeWidth={1.6} /></span><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium leading-tight">{option.label}</span><span className="mt-0.5 block line-clamp-2 text-[11px] leading-snug text-ink-floor">{option.id === "auto" ? "根据创作意图选择合适的模型" : "当前可用的生成模型"}</span></span><span className={`flex size-4 shrink-0 items-center justify-center rounded-full border ${model === option.id ? "border-ink text-ink" : "border-line-strong text-ink-soft"}`}>{model === option.id ? <Check className="size-2.5" strokeWidth={2.5} /> : <span className="text-[12px] leading-none">+</span>}</span></button>)}</div>
    </div>
  </div>;
}

function SkillPopover({ skills, query, onQueryChange, onSkillClick }: { skills: CreationSkill[]; query: string; onQueryChange: (value: string) => void; onSkillClick: (skill: CreationSkill) => void }) {
  return <div aria-label="Skill" className="flex h-[400px] w-[min(450px,calc(100vw-32px))] flex-col overflow-hidden rounded-xl bg-surface-app text-ink">
    <div className="flex h-11 shrink-0 items-center gap-2 px-3 py-3"><span className="min-w-0 flex-1 text-[13px] font-medium leading-5">Skill</span></div>
    <div className="flex h-8 shrink-0 items-center gap-2 px-3 pb-1"><span className="min-w-0 flex-1 text-[12px] font-medium leading-[18px] text-ink-soft">通用</span><label className="flex h-7 w-[212px] shrink-0 items-center gap-0.5 rounded-lg bg-surface-hover/40 pl-1 pr-2"><Search className="ml-1 size-3.5 text-ink-floor" /><input value={query} onChange={(event) => onQueryChange(event.target.value)} aria-label="搜索 Skill" placeholder="搜索 Skill" className="min-w-0 flex-1 bg-transparent text-[12px] leading-none outline-none placeholder:text-ink-floor" /></label></div>
    <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5">{skills.map((skill) => <div key={skill.id} role="button" tabIndex={0} aria-label={`添加 ${skill.name}`} onClick={() => onSkillClick(skill)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSkillClick(skill); } }} className="group flex h-16 cursor-pointer items-center gap-3 rounded-lg px-3 py-3 transition-colors hover:bg-surface-hover"><SkillThumbnail skill={skill} small /><div className="min-w-0 flex-1"><div className="flex min-w-0 items-center gap-1"><span className="max-w-[230px] truncate text-[13px] font-medium leading-5">{skill.name}</span>{skill.category ? <span className="max-w-[180px] truncate rounded bg-surface-hover px-2 text-[11px] leading-5 text-ink-muted">{skill.category}</span> : null}</div><p className="mt-1.5 truncate text-[12px] leading-none text-ink-floor">{skill.description ?? ""}</p></div></div>)}</div>
  </div>;
}

function SkillPill({ skill, onClick }: { skill: CreationSkill; onClick: () => void }) {
  return <button type="button" disabled={!skill.available} aria-label={`使用 Skill ${skill.name}`} onClick={onClick} className="inline-flex min-h-11 max-w-[220px] items-center gap-2 rounded-full border border-line-strong bg-surface-input py-1 pl-1.5 pr-3.5 text-[14px] leading-[21px] text-ink transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong disabled:cursor-not-allowed disabled:opacity-35 sm:h-10 sm:min-h-0"><SkillThumbnail skill={skill} /><span className="truncate">{skill.name}</span></button>;
}

function SkillThumbnail({ skill, small = false }: { skill: CreationSkill; small?: boolean }) {
  const iconUrl = skill.iconAssetId && (skill.iconAssetId.startsWith("http") || skill.iconAssetId.startsWith("/"))
    ? skill.iconAssetId
    : null;
  if (iconUrl) return <img src={iconUrl} alt="" className={small ? "size-7 shrink-0 rounded-md border border-line object-cover" : "h-7 w-12 shrink-0 rounded-[12px] border border-line-strong object-cover"} />;
  return <span className={`grid shrink-0 place-items-center border border-line-strong bg-surface-hover/40 text-ink-soft ${small ? "size-7 rounded-md" : "h-7 w-12 rounded-[12px]"}`}><ImageIcon className={small ? "size-4" : "size-3.5"} strokeWidth={1.5} /></span>;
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
    tag.className = "mr-1 inline-flex h-6 max-w-[170px] items-center gap-1 rounded-lg border border-line bg-surface-node px-1.5 align-middle text-[13px] leading-4 text-ink";
    const label = document.createElement("span");
    label.className = "max-w-[130px] truncate";
    label.textContent = skill.name;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.setAttribute("aria-label", `移除 Skill ${skill.name}`);
    // 触控主路径 ≥44px；桌面仍紧凑。
    remove.className = "grid size-11 shrink-0 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink sm:size-5";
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
