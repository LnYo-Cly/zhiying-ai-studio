"use client";

import type { CreationSkill } from "./portal-api";
import { StudioLauncher } from "./studio-launcher";

export function PortalAgentSection({ enabled, placeholder, maxLength, prompt, model, skills, selectedSkills, onPromptChange, onModelChange, onSubmit, onSkillClick, onSkillRemove, onViewSkills }: { enabled: boolean; placeholder: string; maxLength: number; prompt: string; model: string; skills: CreationSkill[]; selectedSkills: CreationSkill[]; onPromptChange: (value: string) => void; onModelChange: (value: string) => void; onSubmit: () => void; onSkillClick: (skill: CreationSkill) => void | boolean; onSkillRemove: (skill: CreationSkill) => void; onViewSkills: () => void }) {
  return (
    <section id="skills" aria-label="知影 Agent" className="flex w-full flex-col gap-5 border-t border-line-soft/75 pt-10">
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 truncate text-[20px] font-semibold tracking-[-0.02em] text-ink">知影 Agent</h2>
        <button type="button" onClick={onViewSkills} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-[13px] leading-5 text-ink-muted transition-colors duration-150 ease-out hover:bg-ink/[0.06] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong">
          查看全部 Skills
          <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
        </button>
      </div>
      <StudioLauncher enabled={enabled} placeholder={placeholder} maxLength={maxLength} prompt={prompt} model={model} skills={skills} selectedSkills={selectedSkills} onPromptChange={onPromptChange} onModelChange={onModelChange} onSubmit={onSubmit} onSkillClick={onSkillClick} onSkillRemove={onSkillRemove} />
    </section>
  );
}
