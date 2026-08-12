import { Image as ImageIcon, Plus } from "lucide-react";
import type { CreationSkill } from "./portal-api";

type SkillGroup = { label: string; skills: CreationSkill[] };

export function PortalSkillGroups({ skills, onSelect }: { skills: CreationSkill[]; onSelect: (skill: CreationSkill) => void }) {
  const groups = groupSkills(skills);
  if (groups.length === 0) return null;

  return <div className="relative z-[1] grid gap-4 px-1 pb-1 sm:grid-cols-2 lg:grid-cols-3">
    {groups.map((group) => <section key={group.label} aria-label={`${group.label} Skills`} className="min-w-0">
      <header className="flex h-[46px] items-center justify-between px-2">
        <h3 className="truncate text-[14px] font-medium leading-[22px] text-white">{group.label}</h3>
        <span className="inline-flex h-7 shrink-0 items-center rounded-full px-2 text-[12px] leading-[18px] text-white/60">共 {group.skills.length} 个</span>
      </header>
      <div className="grid gap-2">
        {group.skills.slice(0, 3).map((skill) => <SkillGroupCard key={skill.id} skill={skill} onSelect={onSelect} />)}
      </div>
    </section>)}
  </div>;
}

function SkillGroupCard({ skill, onSelect }: { skill: CreationSkill; onSelect: (skill: CreationSkill) => void }) {
  const image = skill.iconAssetId && (skill.iconAssetId.startsWith("/") || skill.iconAssetId.startsWith("http")) ? skill.iconAssetId : null;
  return <button type="button" disabled={!skill.available} onClick={() => onSelect(skill)} className="group flex min-h-16 items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors duration-150 hover:bg-white/[0.07] focus-visible:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-not-allowed disabled:opacity-40">
    {image ? <img src={image} alt="" className="size-12 shrink-0 rounded-lg object-cover" /> : <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-white/[0.07] text-white/55"><ImageIcon className="size-5" /></span>}
    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium leading-5 text-white">{skill.name}</span><span className="mt-0.5 block line-clamp-2 text-[12px] leading-[18px] text-white/45">{skill.description || "暂无说明"}</span></span>
    <span className="grid size-5 shrink-0 place-items-center rounded-full border border-white/15 text-white/55 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"><Plus className="size-3" /></span>
  </button>;
}

function groupSkills(skills: CreationSkill[]): SkillGroup[] {
  const groups = new Map<string, CreationSkill[]>();
  for (const skill of skills) {
    const label = skill.category?.trim() || "通用创作";
    groups.set(label, [...(groups.get(label) ?? []), skill]);
  }
  return [...groups.entries()].map(([label, items]) => ({ label, skills: items }));
}
