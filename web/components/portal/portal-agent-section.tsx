"use client";

import type { CreationSkill } from "./portal-api";
import { StudioLauncher } from "./studio-launcher";

export function PortalAgentSection({ enabled, placeholder, maxLength, prompt, model, skills, selectedSkills, onPromptChange, onModelChange, onSubmit, onSkillClick, onSkillRemove, onViewSkills }: { enabled: boolean; placeholder: string; maxLength: number; prompt: string; model: string; skills: CreationSkill[]; selectedSkills: CreationSkill[]; onPromptChange: (value: string) => void; onModelChange: (value: string) => void; onSubmit: () => void; onSkillClick: (skill: CreationSkill) => void | boolean; onSkillRemove: (skill: CreationSkill) => void; onViewSkills: () => void }) {
  return (
    <section id="skills" aria-label="知影 Agent" className="flex w-full flex-col gap-5">
      <div className="flex h-8 items-start gap-3">
        <div className="flex min-w-0 flex-1 items-center pl-2">
          <h2 className="m-0 truncate text-[20px] font-semibold leading-7 text-[#f7f7f7]">知影 Agent</h2>
        </div>
        <button type="button" onClick={onViewSkills} className="flex h-8 min-w-24 shrink-0 items-center justify-center gap-1 rounded-full px-2.5 text-[13px] leading-5 text-white/60 transition-colors duration-150 ease-out hover:bg-white/[0.08] hover:text-[#f7f7f7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">
          查看全部 Skills
          <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
        </button>
      </div>
      <StudioLauncher enabled={enabled} placeholder={placeholder} maxLength={maxLength} prompt={prompt} model={model} skills={skills} selectedSkills={selectedSkills} onPromptChange={onPromptChange} onModelChange={onModelChange} onSubmit={onSubmit} onSkillClick={onSkillClick} onSkillRemove={onSkillRemove} />
    </section>
  );
}
