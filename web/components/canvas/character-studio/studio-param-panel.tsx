"use client";

import { CHARACTER_STUDIO_SECTIONS, type StylingField } from "@/lib/zhiying/character-studio";
import type { CharacterStyling } from "@/lib/zhiying/workflow-model";

/**
 * 右侧参数面板：按 section 渲染字段（单选 chips / multi 开关组）。
 * 所有选项短语来自 character-studio.ts 词表，组件不另写 prompt 文案。
 */
export function StudioParamPanel({ sectionId, styling, onSelect, onToggle }: {
  sectionId: string;
  styling: CharacterStyling;
  onSelect: (fieldKey: string, value: string) => void;
  onToggle: (fieldKey: string, value: string) => void;
}) {
  const section = CHARACTER_STUDIO_SECTIONS.find((item) => item.id === sectionId);
  if (!section) return null;
  return (
    <div className="flex flex-col gap-4" data-studio-params={sectionId}>
      {section.fields.map((field) => (
        <ParamGroup
          key={field.key}
          field={field}
          styling={styling}
          onSelect={onSelect}
          onToggle={onToggle}
        />
      ))}
    </div>
  );
}

function ParamGroup({ field, styling, onSelect, onToggle }: {
  field: StylingField;
  styling: CharacterStyling;
  onSelect: (fieldKey: string, value: string) => void;
  onToggle: (fieldKey: string, value: string) => void;
}) {
  const raw = styling.selections[field.key];
  const active = new Set(Array.isArray(raw) ? raw : raw ? [raw] : []);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] font-semibold text-ink-muted">
        {field.label}
        {field.multi ? <span className="ml-1 font-normal text-ink-floor">多选</span> : null}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {field.options.map((option) => {
          const on = active.has(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              onClick={() => (field.multi ? onToggle(field.key, option.value) : onSelect(field.key, option.value))}
              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                on
                  ? "border-ink/60 bg-surface-hover text-ink"
                  : "border-line-soft bg-surface-node text-ink-muted hover:border-line-strong hover:text-ink"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
