"use client";

import {
  ArrowDown,
  ArrowUp,
  Check,
  Clipboard,
  Copy,
  Database,
  Download,
  Film,
  Home,
  RotateCcw,
  Save,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  buildGenerationReferencePackage,
  getActiveCostume,
  getAssetSummary,
  serializeAssetLibrary,
  type AssetLibrary,
  type CharacterCard,
  type ReferenceImageAsset,
  type SceneCard,
  type StoryboardShot,
  type StoryboardShotId,
} from "@/lib/zhiying/asset-model";
import { clearAssetLibrary, loadAssetLibrary, saveAssetLibrary } from "@/lib/zhiying/local-asset-store";

const persistenceCopy = {
  seed: "当前展示 M1 种子样例，尚未写入本机。",
  loaded: "已从本机 localStorage 读取草稿。",
  saved: "已保存到本机 localStorage。",
  reset: "已清除本机草稿并恢复默认样例。",
  copied: "引用包 JSON 已复制。",
  edited: "已有未保存修改，点击保存写入本机。",
  exported: "资产库 JSON 已导出。",
};

type PersistenceState = keyof typeof persistenceCopy;

export function M1AssetWorkbench({ initialLibrary }: { initialLibrary: AssetLibrary }) {
  const [library, setLibrary] = useState(() => initialLibrary);
  const [selectedShotId, setSelectedShotId] = useState<StoryboardShotId | null>(
    () => initialLibrary.storyboardShots[0]?.id ?? null
  );
  const [persistenceState, setPersistenceState] = useState<PersistenceState>("seed");

  useEffect(() => {
    const storedLibrary = loadAssetLibrary(window.localStorage);
    if (storedLibrary) {
      setLibrary(storedLibrary);
      setSelectedShotId(storedLibrary.storyboardShots[0]?.id ?? null);
      setPersistenceState("loaded");
    }
  }, []);

  useEffect(() => {
    if (library.storyboardShots.length === 0) {
      setSelectedShotId(null);
      return;
    }

    if (!library.storyboardShots.some((shot) => shot.id === selectedShotId)) {
      setSelectedShotId(library.storyboardShots[0].id);
    }
  }, [library.storyboardShots, selectedShotId]);

  const summary = useMemo(() => getAssetSummary(library), [library]);
  const activeShot =
    library.storyboardShots.find((shot) => shot.id === selectedShotId) ?? library.storyboardShots[0];
  const referencePackage = useMemo(
    () => (activeShot ? buildGenerationReferencePackage(library, activeShot) : null),
    [activeShot, library]
  );
  const referencePackageJson = useMemo(
    () => JSON.stringify(referencePackage, null, 2),
    [referencePackage]
  );

  function handleSave() {
    setLibrary(saveAssetLibrary(window.localStorage, library));
    setPersistenceState("saved");
  }

  function handleReset() {
    clearAssetLibrary(window.localStorage);
    setLibrary(initialLibrary);
    setSelectedShotId(initialLibrary.storyboardShots[0]?.id ?? null);
    setPersistenceState("reset");
  }

  function patchCharacter(patch: Partial<CharacterCard>) {
    setLibrary((current) => ({
      ...current,
      characters: current.characters.map((character, index) =>
        index === 0 ? { ...character, ...patch } : character
      ),
    }));
    setPersistenceState("edited");
  }

  function patchScene(patch: Partial<SceneCard>) {
    setLibrary((current) => ({
      ...current,
      scenes: current.scenes.map((scene, index) => (index === 0 ? { ...scene, ...patch } : scene)),
    }));
    setPersistenceState("edited");
  }

  function patchShot(patch: { title?: string; prompt?: string; targetSeconds?: number }) {
    if (!activeShot) {
      return;
    }

    setLibrary((current) => ({
      ...current,
      storyboardShots: current.storyboardShots.map((shot) =>
        shot.id === activeShot.id ? { ...shot, ...patch } : shot
      ),
    }));
    setPersistenceState("edited");
  }

  function moveShot(shotId: StoryboardShotId, direction: -1 | 1) {
    const currentIndex = library.storyboardShots.findIndex((shot) => shot.id === shotId);
    const targetIndex = currentIndex + direction;

    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= library.storyboardShots.length) {
      return;
    }

    setLibrary((current) => {
      const nextShots = [...current.storyboardShots];
      [nextShots[currentIndex], nextShots[targetIndex]] = [nextShots[targetIndex], nextShots[currentIndex]];

      return {
        ...current,
        storyboardShots: normalizeStoryboardIndexes(nextShots),
      };
    });
    setSelectedShotId(shotId);
    setPersistenceState("edited");
  }

  function duplicateShot(shotId: StoryboardShotId) {
    const sourceIndex = library.storyboardShots.findIndex((shot) => shot.id === shotId);
    const sourceShot = library.storyboardShots[sourceIndex];

    if (!sourceShot) {
      return;
    }

    const nextShotId: StoryboardShotId = `shot_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 7)}`;
    const duplicatedShot: StoryboardShot = {
      ...sourceShot,
      id: nextShotId,
      title: `${sourceShot.title} · 副本`,
    };

    setLibrary((current) => {
      const nextShots = [...current.storyboardShots];
      nextShots.splice(sourceIndex + 1, 0, duplicatedShot);

      return {
        ...current,
        storyboardShots: normalizeStoryboardIndexes(nextShots),
      };
    });
    setSelectedShotId(nextShotId);
    setPersistenceState("edited");
  }

  async function handleCopyReferencePackage() {
    await navigator.clipboard.writeText(referencePackageJson);
    setPersistenceState("copied");
  }

  function handleExportLibrary() {
    const url = URL.createObjectURL(
      new Blob([serializeAssetLibrary(library)], { type: "application/json" })
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${library.projectId}-asset-library.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setPersistenceState("exported");
  }

  return (
    <main className="min-h-screen bg-[#f5f7fb] text-zinc-950">
      <section className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-5 md:px-8 md:py-8">
        <header className="flex flex-col gap-4 rounded-[2rem] border border-white/70 bg-white/88 p-5 shadow-[0_24px_80px_rgba(15,23,42,0.08)] backdrop-blur md:flex-row md:items-center md:justify-between md:p-6">
          <div className="flex items-start gap-4">
            <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-zinc-950 text-white shadow-lg shadow-cyan-500/20">
              <Sparkles className="size-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-cyan-100 text-cyan-950 hover:bg-cyan-100">M1 · G1</Badge>
                <Badge variant="outline" className="border-zinc-200 bg-white text-zinc-600">
                  Local-first draft
                </Badge>
              </div>
              <h1 className="mt-2 text-2xl font-black tracking-[-0.05em] md:text-4xl">
                资产驱动工作台雏形
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600 md:text-base">
                先把角色卡、场景卡、参考图和分镜引用包定成模型中立的数据结构；后续 Seedance / Kling 适配器只翻译这份引用包。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-zinc-200 bg-white px-4 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50"
            >
              <Home className="size-4" />
              首页
            </Link>
            <Button className="h-10 rounded-full bg-zinc-950 px-4 text-white hover:bg-zinc-800" onClick={handleSave}>
              <Save className="size-4" />
              保存到本机
            </Button>
            <Button className="h-10 rounded-full" variant="outline" onClick={handleExportLibrary}>
              <Download className="size-4" />
              导出 JSON
            </Button>
            <Button className="h-10 rounded-full" variant="outline" onClick={handleReset}>
              <RotateCcw className="size-4" />
              恢复默认
            </Button>
          </div>
        </header>

        <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)_360px]">
          <aside className="flex flex-col gap-4">
            <Card className="rounded-[1.5rem] border-white/80 bg-white shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base font-bold">
                  <Database className="size-4" />
                  本地资产库
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2 text-sm">
                <SummaryMetric label="角色卡" value={summary.characters} />
                <SummaryMetric label="场景卡" value={summary.scenes} />
                <SummaryMetric label="参考图" value={summary.referenceImages} />
                <SummaryMetric label="分镜" value={summary.storyboardShots} />
              </CardContent>
            </Card>

            {library.characters.map((character) => (
              <CharacterPanel key={character.id} character={character} />
            ))}

            {library.scenes.map((scene) => (
              <ScenePanel key={scene.id} scene={scene} />
            ))}
          </aside>

          <section className="flex min-w-0 flex-col gap-4">
            <StoryboardBoard
              shots={library.storyboardShots}
              selectedShotId={activeShot?.id ?? null}
              onSelect={setSelectedShotId}
              onMove={moveShot}
              onDuplicate={duplicateShot}
            />

            <Card className="rounded-[1.75rem] border-white/80 bg-white shadow-sm">
              <CardHeader>
                <CardTitle className="text-base font-bold">草稿编辑</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-3">
                <EditBlock title="角色卡">
                  <EditInput label="姓名" value={library.characters[0]?.name ?? ""} onChange={(value) => patchCharacter({ name: value })} />
                  <EditInput label="一句话" value={library.characters[0]?.oneLine ?? ""} onChange={(value) => patchCharacter({ oneLine: value })} />
                  <EditArea label="视觉锚点" value={library.characters[0]?.visualIdentity ?? ""} onChange={(value) => patchCharacter({ visualIdentity: value })} />
                  <EditArea label="注入说明" value={library.characters[0]?.injectionNotes ?? ""} onChange={(value) => patchCharacter({ injectionNotes: value })} />
                </EditBlock>
                <EditBlock title="场景卡">
                  <EditInput label="名称" value={library.scenes[0]?.name ?? ""} onChange={(value) => patchScene({ name: value })} />
                  <EditInput label="地点" value={library.scenes[0]?.location ?? ""} onChange={(value) => patchScene({ location: value })} />
                  <EditArea label="光照" value={library.scenes[0]?.lighting ?? ""} onChange={(value) => patchScene({ lighting: value })} />
                  <EditArea label="注入说明" value={library.scenes[0]?.injectionNotes ?? ""} onChange={(value) => patchScene({ injectionNotes: value })} />
                </EditBlock>
                <EditBlock
                  title={
                    activeShot
                      ? `当前分镜 · Shot ${activeShot.index.toString().padStart(2, "0")}`
                      : "当前分镜"
                  }
                >
                  <EditInput label="标题" value={activeShot?.title ?? ""} onChange={(value) => patchShot({ title: value })} />
                  <EditInput label="秒数" type="number" value={String(activeShot?.targetSeconds ?? 8)} onChange={(value) => patchShot({ targetSeconds: Number(value) || 1 })} />
                  <EditArea label="Prompt" value={activeShot?.prompt ?? ""} onChange={(value) => patchShot({ prompt: value })} />
                </EditBlock>
              </CardContent>
            </Card>

            <Card className="rounded-[1.75rem] border-white/80 bg-white shadow-sm">
              <CardHeader>
                <div className="flex items-center justify-between gap-3">
                  <CardTitle className="flex items-center gap-2 text-base font-bold">
                    <Film className="size-4" />
                    分镜 Prompt → 规范引用包
                  </CardTitle>
                  <Badge variant="outline" className="border-zinc-200 text-zinc-500">
                    {activeShot?.targetSeconds ?? 0}s
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {activeShot ? (
                  <>
                    <div className="rounded-3xl bg-zinc-950 p-5 text-white">
                      <div className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-300">
                        Shot {activeShot.index.toString().padStart(2, "0")}
                      </div>
                      <h2 className="mt-2 text-2xl font-black tracking-[-0.05em]">{activeShot.title}</h2>
                      <p className="mt-3 text-sm leading-6 text-white/76">{activeShot.prompt}</p>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      <PackageBlock
                        title="角色注入"
                        items={referencePackage?.characters.flatMap((character) =>
                          character.references.map((reference) => `${character.name} / ${reference.label}`)
                        )}
                      />
                      <PackageBlock
                        title="场景注入"
                        items={[
                          referencePackage?.scene?.name,
                          referencePackage?.scene?.background?.label,
                          referencePackage?.scene?.lighting,
                        ].filter(Boolean)}
                      />
                      <PackageBlock
                        title="风格 / 参考图"
                        items={referencePackage?.looseReferences.map((reference) => reference.label)}
                      />
                      <PackageBlock
                        title="首尾帧链接"
                        items={[
                          referencePackage?.continuity.incomingFrame
                            ? `首帧: ${referencePackage.continuity.incomingFrame.label}`
                            : "首帧: 本镜无上镜尾帧",
                          referencePackage?.continuity.expectedTailFrame
                            ? `预期尾帧: ${referencePackage.continuity.expectedTailFrame.label}`
                            : "预期尾帧: 待生成后回写",
                        ]}
                      />
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-zinc-500">暂无分镜。</p>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-[1.75rem] border-white/80 bg-white shadow-sm">
              <CardHeader>
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <CardTitle className="text-base font-bold">Adapter 输入 JSON</CardTitle>
                  <Button className="h-9 rounded-full" variant="outline" onClick={handleCopyReferencePackage}>
                    <Clipboard className="size-4" />
                    复制引用包
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <pre className="max-h-[360px] overflow-auto rounded-3xl bg-zinc-950 p-4 text-xs leading-5 text-cyan-50">
                  {referencePackageJson}
                </pre>
              </CardContent>
            </Card>
          </section>

          <aside className="flex flex-col gap-4">
            <Card className="rounded-[1.5rem] border-white/80 bg-white shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base font-bold">
                  <Check className="size-4 text-emerald-500" />
                  存储边界
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm leading-6 text-zinc-600">
                <p className="rounded-2xl bg-cyan-50 p-3 text-cyan-950">{persistenceCopy[persistenceState]}</p>
                <p>
                  Key: <code className="rounded bg-zinc-100 px-1.5 py-0.5">zhiying:m1:asset-library:v1</code>
                </p>
                <p>Updated: {formatIso(library.updatedAt)}</p>
                <p>这里先只存浏览器本机草稿；PostgreSQL / 后端 API 等到 G1/G2 需要服务端持久化时再建。</p>
              </CardContent>
            </Card>

            <Card className="rounded-[1.5rem] border-white/80 bg-white shadow-sm">
              <CardHeader>
                <CardTitle className="text-base font-bold">参考图资产</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {library.referenceImages.map((reference) => (
                  <ReferenceRow key={reference.id} reference={reference} />
                ))}
              </CardContent>
            </Card>
          </aside>
        </div>
      </section>
    </main>
  );
}

function StoryboardBoard({
  shots,
  selectedShotId,
  onSelect,
  onMove,
  onDuplicate,
}: {
  shots: StoryboardShot[];
  selectedShotId: StoryboardShotId | null;
  onSelect: (shotId: StoryboardShotId) => void;
  onMove: (shotId: StoryboardShotId, direction: -1 | 1) => void;
  onDuplicate: (shotId: StoryboardShotId) => void;
}) {
  return (
    <Card className="overflow-hidden rounded-[1.75rem] border-white/80 bg-white shadow-sm">
      <CardHeader className="border-b border-zinc-100 bg-[radial-gradient(circle_at_12%_0%,rgba(34,211,238,0.16),transparent_34%),linear-gradient(180deg,#ffffff,#f8fafc)]">
        <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <Film className="size-4" />
              轻量分镜板
            </CardTitle>
            <p className="mt-2 text-sm leading-6 text-zinc-600">
              先用镜头带管理 3-5 个分镜：选中、上移、下移、复制。这里不是画布，不引入拖拽依赖。
            </p>
          </div>
          <Badge variant="outline" className="w-fit border-cyan-200 bg-cyan-50 text-cyan-800">
            Board, not canvas
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-2 p-3">
        {shots.length > 0 ? (
          shots.map((shot, index) => {
            const isActive = shot.id === selectedShotId;

            return (
              <div
                key={shot.id}
                className={`grid gap-2 rounded-3xl border p-2.5 transition md:grid-cols-[minmax(0,1fr)_auto] ${
                  isActive
                    ? "border-zinc-950 bg-zinc-950 text-white shadow-[0_18px_42px_rgba(15,23,42,0.22)]"
                    : "border-zinc-100 bg-zinc-50 text-zinc-950 hover:border-cyan-200 hover:bg-cyan-50/50"
                }`}
              >
                <button
                  type="button"
                  className="min-w-0 rounded-2xl px-2 py-1 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-cyan-300"
                  aria-pressed={isActive}
                  onClick={() => onSelect(shot.id)}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-black tracking-[0.14em] ${
                        isActive ? "bg-cyan-300 text-zinc-950" : "bg-white text-zinc-500"
                      }`}
                    >
                      SHOT {shot.index.toString().padStart(2, "0")}
                    </span>
                    <span className={`text-xs ${isActive ? "text-white/62" : "text-zinc-500"}`}>
                      {shot.targetSeconds}s · {shot.modelPreference}
                    </span>
                  </div>
                  <div className="mt-2 truncate text-base font-black tracking-[-0.04em]">{shot.title}</div>
                  <p className={`mt-1 line-clamp-2 text-sm leading-5 ${isActive ? "text-white/72" : "text-zinc-600"}`}>
                    {shot.prompt}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <ShotChip active={isActive}>{shot.characterIds.length} 角色</ShotChip>
                    <ShotChip active={isActive}>{shot.referenceImageIds.length} 风格参考</ShotChip>
                    <ShotChip active={isActive}>{shot.incomingFrameRefId ? "有首帧" : "无首帧"}</ShotChip>
                    <ShotChip active={isActive}>{shot.expectedTailFrameRefId ? "预期尾帧" : "尾帧待回写"}</ShotChip>
                  </div>
                </button>

                <div className="flex items-center justify-end gap-1 self-center md:flex-col">
                  <Button
                    type="button"
                    variant={isActive ? "secondary" : "ghost"}
                    size="icon-sm"
                    aria-label="上移分镜"
                    disabled={index === 0}
                    onClick={() => onMove(shot.id, -1)}
                  >
                    <ArrowUp className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant={isActive ? "secondary" : "ghost"}
                    size="icon-sm"
                    aria-label="下移分镜"
                    disabled={index === shots.length - 1}
                    onClick={() => onMove(shot.id, 1)}
                  >
                    <ArrowDown className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant={isActive ? "secondary" : "ghost"}
                    size="icon-sm"
                    aria-label="复制分镜"
                    onClick={() => onDuplicate(shot.id)}
                  >
                    <Copy className="size-4" />
                  </Button>
                </div>
              </div>
            );
          })
        ) : (
          <p className="rounded-3xl bg-zinc-50 p-4 text-sm text-zinc-500">暂无分镜。</p>
        )}
      </CardContent>
    </Card>
  );
}

function ShotChip({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
        active ? "bg-white/10 text-white/70" : "bg-white text-zinc-500"
      }`}
    >
      {children}
    </span>
  );
}

function EditBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-3 rounded-3xl border border-zinc-100 bg-zinc-50 p-4">
      <h2 className="text-sm font-bold text-zinc-950">{title}</h2>
      {children}
    </div>
  );
}

function EditInput({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "number";
}) {
  return (
    <label className="block text-xs font-medium text-zinc-500">
      {label}
      <input
        className="mt-1 h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-950 outline-none transition focus:border-cyan-300 focus:ring-2 focus:ring-cyan-100"
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function EditArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block text-xs font-medium text-zinc-500">
      {label}
      <textarea
        className="mt-1 min-h-20 w-full resize-none rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm leading-5 text-zinc-950 outline-none transition focus:border-cyan-300 focus:ring-2 focus:ring-cyan-100"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function SummaryMetric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl bg-zinc-50 p-3">
      <div className="text-2xl font-black tracking-[-0.05em]">{value}</div>
      <div className="mt-1 text-xs text-zinc-500">{label}</div>
    </div>
  );
}

function CharacterPanel({ character }: { character: CharacterCard }) {
  const activeCostume = getActiveCostume(character);

  return (
    <Card className="rounded-[1.5rem] border-white/80 bg-white shadow-sm">
      <CardHeader>
        <CardTitle className="text-base font-bold">{character.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm leading-6 text-zinc-600">
        <p className="font-medium text-zinc-950">{character.oneLine}</p>
        <p>{character.visualIdentity}</p>
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">三视图</Badge>
          <Badge variant="secondary">表情 {character.referenceImageIds.expressions.length}</Badge>
          <Badge variant="secondary">姿态 {character.referenceImageIds.poses.length}</Badge>
        </div>
        {activeCostume ? (
          <div className="rounded-2xl bg-zinc-50 p-3">
            <div className="text-xs font-semibold text-zinc-500">当前服饰</div>
            <div className="mt-1 font-medium text-zinc-950">{activeCostume.name}</div>
            <p className="mt-1 text-xs leading-5">{activeCostume.visualNotes}</p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function ScenePanel({ scene }: { scene: SceneCard }) {
  return (
    <Card className="rounded-[1.5rem] border-white/80 bg-white shadow-sm">
      <CardHeader>
        <CardTitle className="text-base font-bold">{scene.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm leading-6 text-zinc-600">
        <p className="font-medium text-zinc-950">{scene.location}</p>
        <p>{scene.mood}</p>
        <p>{scene.lighting}</p>
        <div className="flex flex-wrap gap-2">
          {scene.spatialRules.map((rule) => (
            <Badge key={rule} variant="outline" className="border-zinc-200 text-zinc-600">
              {rule}
            </Badge>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function PackageBlock({ title, items = [] }: { title: string; items?: Array<string | undefined> }) {
  const visibleItems = items.filter(Boolean);

  return (
    <div className="rounded-3xl border border-zinc-100 bg-zinc-50 p-4">
      <h3 className="text-sm font-bold text-zinc-950">{title}</h3>
      <ul className="mt-3 space-y-2 text-sm leading-5 text-zinc-600">
        {visibleItems.map((item) => (
          <li key={item} className="flex gap-2">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-cyan-400" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReferenceRow({ reference }: { reference: ReferenceImageAsset }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-zinc-100 bg-zinc-50 p-2.5">
      <div className={`size-11 shrink-0 rounded-2xl ${referenceTone(reference.role)}`} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-zinc-950">{reference.label}</div>
        <div className="truncate text-xs text-zinc-500">{reference.role}</div>
      </div>
    </div>
  );
}

function referenceTone(role: ReferenceImageAsset["role"]) {
  switch (role) {
    case "character-front":
    case "character-side":
    case "character-back":
    case "expression":
    case "pose":
    case "costume":
      return "bg-[radial-gradient(circle_at_35%_28%,#fde68a,transparent_28%),linear-gradient(135deg,#7c3aed,#111827)]";
    case "scene-background":
      return "bg-[radial-gradient(circle_at_72%_22%,#67e8f9,transparent_26%),linear-gradient(135deg,#164e63,#020617)]";
    case "style":
      return "bg-[radial-gradient(circle_at_35%_35%,#f0abfc,transparent_28%),linear-gradient(135deg,#86198f,#312e81)]";
    case "first-frame":
    case "tail-frame":
      return "bg-[radial-gradient(circle_at_45%_30%,#a7f3d0,transparent_28%),linear-gradient(135deg,#047857,#020617)]";
    default:
      return "bg-[linear-gradient(135deg,#d4d4d8,#71717a)]";
  }
}

function formatIso(value: string) {
  return value.replace("T", " ").slice(0, 19);
}

function normalizeStoryboardIndexes(shots: StoryboardShot[]): StoryboardShot[] {
  return shots.map((shot, index) => ({
    ...shot,
    index: index + 1,
  }));
}

