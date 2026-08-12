"use client";

import type { CreationSkill } from "./portal-api";
import { PortalSkillGroups } from "./portal-skill-groups";
import { StudioLauncher } from "./studio-launcher";

export function PortalAgentSection({ enabled, placeholder, maxLength, prompt, model, skills, selectedSkills, loading, onPromptChange, onModelChange, onSubmit, onSkillClick, onSkillRemove, onViewSkills }: { enabled: boolean; placeholder: string; maxLength: number; prompt: string; model: string; skills: CreationSkill[]; selectedSkills: CreationSkill[]; loading?: boolean; onPromptChange: (value: string) => void; onModelChange: (value: string) => void; onSubmit: () => void; onSkillClick: (skill: CreationSkill) => void | boolean; onSkillRemove: (skill: CreationSkill) => void; onViewSkills: () => void }) {
  const selectSkill = (skill: CreationSkill) => { if (skill.available) onSkillClick(skill); };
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
      <div className="relative flex flex-col gap-5 overflow-hidden rounded-[24px] border border-white/[0.08] bg-[#171b17] p-2">
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(255,255,255,.04),transparent_50%)]" />
        <div className="relative z-[1] flex w-full justify-center py-8 sm:py-10">
          <StudioLauncher enabled={enabled} placeholder={placeholder} maxLength={maxLength} prompt={prompt} model={model} skills={skills} selectedSkills={selectedSkills} onPromptChange={onPromptChange} onModelChange={onModelChange} onSubmit={onSubmit} onSkillClick={onSkillClick} onSkillRemove={onSkillRemove} />
        </div>
        <PortalSkillGroups skills={skills} onSelect={selectSkill} loading={loading} />
      </div>
    </section>
  );
}
