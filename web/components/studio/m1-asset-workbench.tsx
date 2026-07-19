"use client";

import {
  ArrowDown,
  ArrowUp,
  Check,
  Clipboard,
  Copy,
  Database,
  Download,
  ExternalLink,
  Film,
  Home,
  Keyboard,
  Pin,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchCurrentUser, getStoredUser, type AuthUser } from "@/lib/auth/auth-client";
import {
  buildGenerationReferencePackage,
  getActiveCostume,
  getAssetSummary,
  serializeAssetLibrary,
  type AssetLibrary,
  type CharacterCard,
  type GenerationReferencePackage,
  type ReferenceImageAsset,
  type SceneCard,
  type StoryboardShot,
  type StoryboardShotId,
} from "@/lib/zhiying/asset-model";
import { clearAssetLibrary, loadAssetLibrary, saveAssetLibrary } from "@/lib/zhiying/local-asset-store";
import {
  getBackendProjectTitle,
  loadBackendWorkspace,
  syncAssetLibraryToBackend,
  type BackendWorkspace,
  type WorkspaceApiError,
} from "@/lib/zhiying/workspace-api-client";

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

type QuickPickCandidate = {
  id: string;
  key: string;
  title: string;
  provider: "Auto" | "Seedance" | "Kling";
  route: string;
  motion: string;
  framePlan: string;
  keep: string;
  risk: string;
  durationSeconds: number;
  consistencyScore: number;
  continuityScore: number;
  accent: string;
  tailFrameLabel: string;
};

const quickPickBlueprints = [
  {
    title: "角色稳态优先",
    provider: "Seedance",
    route: "三视图强注入 · 冷色电影感",
    motion: "中速推进到人物半身，雨丝和发梢高光保持克制。",
    framePlan: "保留角色正脸锚点，动作幅度较小，适合锁定脸型。",
    keep: "脸型 / 黑夹克 / 冷色轮廓光",
    risk: "运动张力偏弱",
    accent:
      "bg-[radial-gradient(circle_at_30%_22%,rgba(255,255,255,0.86),transparent_12%),radial-gradient(circle_at_70%_34%,rgba(34,211,238,0.72),transparent_20%),linear-gradient(135deg,#0f172a,#2563eb_48%,#020617)]",
    consistencyBase: 91,
    continuityBase: 82,
  },
  {
    title: "动作连续优先",
    provider: "Kling",
    route: "首尾帧参 · 护栏动作接镜",
    motion: "从上镜尾帧的手部动作接入，轻微横移后落到旧钥匙特写。",
    framePlan: "优先匹配上镜尾帧的手、护栏和雨夜反光。",
    keep: "手部位置 / 护栏方向 / 积水反光",
    risk: "脸部细节会短暂偏暗",
    accent:
      "bg-[radial-gradient(circle_at_62%_22%,rgba(167,243,208,0.92),transparent_14%),radial-gradient(circle_at_34%_56%,rgba(20,184,166,0.72),transparent_24%),linear-gradient(135deg,#064e3b,#0f172a_58%,#020617)]",
    consistencyBase: 86,
    continuityBase: 93,
  },
  {
    title: "氛围张力优先",
    provider: "Auto",
    route: "Seedance / Kling 双路择优",
    motion: "广告牌闪烁照亮人物侧脸，镜头俯冲后快速收束到表情。",
    framePlan: "更强调戏剧化构图和雨夜悬疑氛围。",
    keep: "天台空间 / 广告牌光源 / 警觉情绪",
    risk: "角色服饰边缘需人工复核",
    accent:
      "bg-[radial-gradient(circle_at_28%_26%,rgba(240,171,252,0.9),transparent_16%),radial-gradient(circle_at_72%_44%,rgba(251,191,36,0.7),transparent_20%),linear-gradient(135deg,#4c1d95,#111827_56%,#020617)]",
    consistencyBase: 84,
    continuityBase: 86,
  },
] as const;

const externalProductReferencePins = [
  {
    label: "即梦短剧 · 冷色雨夜运镜",
    source: "现有产品样式参考",
    uri: "external://product-reference/jimeng/vertical-rain-night",
    role: "style",
  },
  {
    label: "可灵样片 · 首尾帧接镜节奏",
    source: "现有产品视频参考",
    uri: "external://product-reference/kling/frame-continuity",
    role: "video",
  },
  {
    label: "聚合平台案例 · 多模型候选排布",
    source: "现有产品 UX 参考",
    uri: "external://product-reference/multi-model/candidate-layout",
    role: "ux",
  },
] as const;

type BackendStatus = "checking" | "anonymous" | "idle" | "syncing" | "ready" | "error";

export function M1AssetWorkbench({ initialLibrary }: { initialLibrary: AssetLibrary }) {
  const [library, setLibrary] = useState(() => initialLibrary);
  const [selectedShotId, setSelectedShotId] = useState<StoryboardShotId | null>(
    () => initialLibrary.storyboardShots[0]?.id ?? null
  );
  const [persistenceState, setPersistenceState] = useState<PersistenceState>("seed");
  const [quickPickRoundByShotId, setQuickPickRoundByShotId] = useState<Record<StoryboardShotId, number>>({});
  const [selectedCandidateByShotId, setSelectedCandidateByShotId] = useState<Record<StoryboardShotId, string>>({});
  const [acceptedCandidateByShotId, setAcceptedCandidateByShotId] = useState<Record<StoryboardShotId, string>>({});
  const [quickPickNotice, setQuickPickNotice] = useState("M1 mock 候选已就绪：选中候选后可采用或重抽，不会请求 /v1/videos。");
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => getStoredUser());
  const [backendStatus, setBackendStatus] = useState<BackendStatus>("checking");
  const [backendMessage, setBackendMessage] = useState("正在检测登录态与后端项目。");
  const [backendWorkspace, setBackendWorkspace] = useState<BackendWorkspace>({ project: null, assets: [] });

  useEffect(() => {
    const storedLibrary = loadAssetLibrary(window.localStorage);
    if (storedLibrary) {
      setLibrary(storedLibrary);
      setSelectedShotId(storedLibrary.storyboardShots[0]?.id ?? null);
      setPersistenceState("loaded");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function checkBackendWorkspace() {
      setCurrentUser(getStoredUser());
      try {
        const user = await fetchCurrentUser();
        if (cancelled) return;
        setCurrentUser(user);
        if (!user) {
          setBackendStatus("anonymous");
          setBackendMessage("未登录：当前只使用本机草稿；登录后可同步项目和资产到 PostgreSQL。");
          return;
        }

        const workspace = await loadBackendWorkspace(library);
        if (cancelled) return;
        setBackendWorkspace(workspace);
        setBackendStatus(workspace.project ? "ready" : "idle");
        setBackendMessage(
          workspace.project
            ? `已连接后端项目 ${workspace.project.projectId}，当前 ${workspace.assets.length} 个后端资产。`
            : `已登录 ${user.email}，后端尚无 ${getBackendProjectTitle(library)}；点击同步会创建项目和资产。`
        );
      } catch (error) {
        if (cancelled) return;
        const apiError = error as WorkspaceApiError;
        if (apiError.status === 401 || apiError.code === "auth_required") {
          setCurrentUser(null);
          setBackendStatus("anonymous");
          setBackendMessage("登录态已过期或不存在：请重新登录后同步到后端。");
          return;
        }
        setBackendStatus("error");
        setBackendMessage(formatBackendError(apiError));
      }
    }

    checkBackendWorkspace();
    return () => {
      cancelled = true;
    };
    // Initial detection only; user-triggered sync refreshes the backend state after local edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  const activeQuickPickRound = activeShot ? quickPickRoundByShotId[activeShot.id] ?? 1 : 1;
  const quickPickCandidates = useMemo(
    () => (activeShot ? buildQuickPickCandidates(activeShot, activeQuickPickRound) : []),
    [activeQuickPickRound, activeShot]
  );
  const selectedQuickPickCandidate =
    quickPickCandidates.find(
      (candidate) => activeShot && candidate.id === selectedCandidateByShotId[activeShot.id]
    ) ??
    quickPickCandidates[0] ??
    null;
  const acceptedQuickPickCandidateId = activeShot ? acceptedCandidateByShotId[activeShot.id] ?? null : null;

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

  function selectQuickPickCandidate(candidateId: string) {
    if (!activeShot) {
      return;
    }

    setSelectedCandidateByShotId((current) => ({
      ...current,
      [activeShot.id]: candidateId,
    }));
  }

  function acceptQuickPickCandidate(candidateId = selectedQuickPickCandidate?.id) {
    if (!activeShot || !candidateId) {
      return;
    }

    const candidate = quickPickCandidates.find((item) => item.id === candidateId) ?? selectedQuickPickCandidate;

    setSelectedCandidateByShotId((current) => ({
      ...current,
      [activeShot.id]: candidateId,
    }));
    setAcceptedCandidateByShotId((current) => ({
      ...current,
      [activeShot.id]: candidateId,
    }));
    setQuickPickNotice(
      `已采用 ${candidate?.key ?? "候选"} 作为 Shot ${activeShot.index
        .toString()
        .padStart(2, "0")} 的 mock 锁定结果；本轮仅记录 UI 状态。`
    );
  }

  function rerollQuickPickCandidates() {
    if (!activeShot) {
      return;
    }

    const nextRound = activeQuickPickRound + 1;
    const nextCandidates = buildQuickPickCandidates(activeShot, nextRound);
    const nextSelectedCandidateId = nextCandidates[0]?.id;

    setQuickPickRoundByShotId((current) => ({
      ...current,
      [activeShot.id]: nextRound,
    }));
    setSelectedCandidateByShotId((current) => ({
      ...current,
      ...(nextSelectedCandidateId ? { [activeShot.id]: nextSelectedCandidateId } : {}),
    }));
    setAcceptedCandidateByShotId((current) => {
      const { [activeShot.id]: _removed, ...rest } = current;
      return rest;
    });
    setQuickPickNotice(
      `已为 Shot ${activeShot.index.toString().padStart(2, "0")} 重抽第 ${nextRound} 轮 mock 候选；真实生成队列待 G2/G3 接入。`
    );
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target;
      const targetElement = target instanceof HTMLElement ? target : null;
      const isTyping =
        targetElement?.tagName === "INPUT" ||
        targetElement?.tagName === "TEXTAREA" ||
        targetElement?.tagName === "SELECT" ||
        targetElement?.isContentEditable;

      if (isTyping || !activeShot) {
        return;
      }

      const numericIndex = ["1", "2", "3"].indexOf(event.key);

      if (numericIndex >= 0) {
        const candidate = quickPickCandidates[numericIndex];

        if (candidate) {
          event.preventDefault();
          selectQuickPickCandidate(candidate.id);
        }

        return;
      }

      if (event.key.toLowerCase() === "a") {
        event.preventDefault();
        acceptQuickPickCandidate();
        return;
      }

      if (event.key.toLowerCase() === "r") {
        event.preventDefault();
        rerollQuickPickCandidates();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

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

  async function handleSyncBackend() {
    setBackendStatus("syncing");
    setBackendMessage("正在通过 Next 同源代理同步项目和资产到后端。");
    try {
      const result = await syncAssetLibraryToBackend(library);
      setCurrentUser(getStoredUser());
      setBackendWorkspace({ project: result.project, assets: result.assets });
      setBackendStatus("ready");
      setBackendMessage(
        `已同步到 PostgreSQL：本次新增 ${result.createdAssets.length} 个资产，复用 ${result.skippedAssets} 个；后端当前 ${result.assets.length} 个资产。`
      );
    } catch (error) {
      const apiError = error as WorkspaceApiError;
      if (apiError.status === 401 || apiError.code === "auth_required") {
        setCurrentUser(null);
        setBackendStatus("anonymous");
        setBackendMessage("请先登录，再把资产库同步到后端。");
        return;
      }
      setBackendStatus("error");
      setBackendMessage(formatBackendError(apiError));
    }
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
                  Local draft + Backend sync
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
            <Button className="h-10 rounded-full bg-cyan-950 px-4 text-white hover:bg-cyan-900" onClick={handleSyncBackend} disabled={backendStatus === "syncing"}>
              <Database className="size-4" />
              {backendStatus === "syncing" ? "同步中..." : "同步到后端"}
            </Button>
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

            <QuickPickResultDrawer
              activeShot={activeShot}
              referencePackage={referencePackage}
              candidates={quickPickCandidates}
              selectedCandidate={selectedQuickPickCandidate}
              acceptedCandidateId={acceptedQuickPickCandidateId}
              round={activeQuickPickRound}
              notice={quickPickNotice}
              onSelectCandidate={selectQuickPickCandidate}
              onAcceptCandidate={acceptQuickPickCandidate}
              onReroll={rerollQuickPickCandidates}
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
                  持久化边界
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm leading-6 text-zinc-600">
                <p className="rounded-2xl bg-cyan-50 p-3 text-cyan-950">{persistenceCopy[persistenceState]}</p>
                <div className="rounded-2xl border border-zinc-200 bg-white p-3">
                  <p className={`font-bold ${backendStatus === "error" ? "text-red-600" : backendStatus === "anonymous" ? "text-amber-700" : "text-emerald-700"}`}>
                    {backendMessage}
                  </p>
                  <div className="mt-2 space-y-1 text-xs text-zinc-500">
                    <p>用户: {currentUser ? `${currentUser.displayName || currentUser.email} (${currentUser.email})` : "未登录"}</p>
                    <p>后端项目: {backendWorkspace.project?.projectId ?? getBackendProjectTitle(library)}</p>
                    <p>后端资产数: {backendWorkspace.assets.length}</p>
                  </div>
                  {!currentUser ? (
                    <Link href="/login?returnTo=/studio" className="mt-3 inline-flex text-xs font-bold text-cyan-800 underline underline-offset-2">
                      去登录 / 注册
                    </Link>
                  ) : null}
                </div>
                <p>
                  Key: <code className="rounded bg-zinc-100 px-1.5 py-0.5">zhiying:m1:asset-library:v1</code>
                </p>
                <p>Updated: {formatIso(library.updatedAt)}</p>
                <p>本机 localStorage 仍用于离线草稿；登录后“同步到后端”会通过项目/资产 API 写入 PostgreSQL，fixture 只作为未登录 fallback。</p>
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

function QuickPickResultDrawer({
  activeShot,
  referencePackage,
  candidates,
  selectedCandidate,
  acceptedCandidateId,
  round,
  notice,
  onSelectCandidate,
  onAcceptCandidate,
  onReroll,
}: {
  activeShot?: StoryboardShot;
  referencePackage: GenerationReferencePackage | null;
  candidates: QuickPickCandidate[];
  selectedCandidate: QuickPickCandidate | null;
  acceptedCandidateId: string | null;
  round: number;
  notice: string;
  onSelectCandidate: (candidateId: string) => void;
  onAcceptCandidate: (candidateId?: string) => void;
  onReroll: () => void;
}) {
  return (
    <Card className="overflow-hidden rounded-[1.5rem] border-zinc-200 bg-white shadow-[0_18px_50px_rgba(15,23,42,0.06)]">
      <CardHeader className="border-b border-zinc-100 bg-white/96 px-4 py-3">
        <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm font-black tracking-[-0.03em]">
              <WandSparkles className="size-4 text-cyan-600" />
              M1 快选候选与结果抽屉
            </CardTitle>
            <p className="mt-1.5 max-w-2xl text-[12px] leading-5 text-zinc-600">
              先用 mock 候选验证选片效率：候选卡旁固定角色 / 场景 / 风格 / 外部产品参考钉，并可一键对比上镜尾帧。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline" className="w-fit border-cyan-200 bg-cyan-50/80 text-cyan-800">
              Round {round}
            </Badge>
            <Badge variant="outline" className="w-fit border-amber-200 bg-amber-50/80 text-amber-800">
              mock only
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3 p-3 md:p-4">
        {activeShot && selectedCandidate ? (
          <>
            <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_316px]">
              <div className="grid gap-2.5 md:grid-cols-3">
                {candidates.map((candidate, index) => (
                  <QuickPickCandidateCard
                    key={candidate.id}
                    candidate={candidate}
                    index={index}
                    selected={candidate.id === selectedCandidate.id}
                    accepted={candidate.id === acceptedCandidateId}
                    onSelect={() => onSelectCandidate(candidate.id)}
                  />
                ))}
              </div>

              <div className="rounded-[22px] border border-zinc-200 bg-white p-3">
                <div className={`relative min-h-32 overflow-hidden rounded-[18px] ${selectedCandidate.accent} shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]`}>
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/86 via-black/34 to-transparent p-3 text-white">
                    <div className="text-[10px] font-black uppercase tracking-[0.22em] text-cyan-200">
                      Candidate {selectedCandidate.key}
                    </div>
                    <div className="mt-1 text-base font-black tracking-[-0.04em]">{selectedCandidate.title}</div>
                    <p className="mt-1 text-[11px] leading-4 text-white/72">{selectedCandidate.motion}</p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <ScorePill label="角色一致" value={selectedCandidate.consistencyScore} />
                  <ScorePill label="连续性" value={selectedCandidate.continuityScore} />
                </div>

                <div className="mt-3 rounded-2xl bg-zinc-50 p-3 text-[12px] leading-5 text-zinc-600">
                  <div className="font-bold text-zinc-950">保留重点：{selectedCandidate.keep}</div>
                  <div className="mt-1">复核风险：{selectedCandidate.risk}</div>
                </div>

                <div className="mt-3 flex gap-2">
                  <Button
                    type="button"
                    className="h-10 flex-1 rounded-full bg-zinc-950 text-white hover:bg-zinc-800"
                    onClick={() => onAcceptCandidate(selectedCandidate.id)}
                  >
                    <Check className="size-4" />
                    采用 {selectedCandidate.key}
                  </Button>
                  <Button type="button" className="h-10 rounded-full" variant="outline" onClick={onReroll}>
                    <RefreshCw className="size-4" />
                    重抽
                  </Button>
                </div>

                <div className="mt-3 flex items-start gap-2 rounded-2xl bg-cyan-50/70 p-3 text-[11px] leading-5 text-cyan-950">
                  <Keyboard className="mt-0.5 size-4 shrink-0" />
                  <span>键盘流：1/2/3 选候选，A 采用，R 重抽。{notice}</span>
                </div>
              </div>
            </div>

            <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
              <ReferencePinDeck referencePackage={referencePackage} />
              <TailFrameComparison referencePackage={referencePackage} candidate={selectedCandidate} />
            </div>
          </>
        ) : (
          <p className="rounded-3xl bg-zinc-50 p-4 text-sm text-zinc-500">暂无可快选的分镜。</p>
        )}
      </CardContent>
    </Card>
  );
}

function QuickPickCandidateCard({
  candidate,
  index,
  selected,
  accepted,
  onSelect,
}: {
  candidate: QuickPickCandidate;
  index: number;
  selected: boolean;
  accepted: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`group min-w-0 rounded-[22px] border p-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
        selected
          ? "border-zinc-950 bg-zinc-950 text-white shadow-[0_16px_38px_rgba(15,23,42,0.22)]"
          : "border-zinc-200 bg-white text-zinc-950 hover:border-cyan-200 hover:bg-cyan-50/40"
      }`}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <div className={`h-20 rounded-[18px] ${candidate.accent}`} />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${selected ? "bg-cyan-300 text-zinc-950" : "bg-zinc-100 text-zinc-500"}`}>
          {index + 1} · {candidate.key}
        </span>
        <span className={`text-[11px] ${selected ? "text-white/62" : "text-zinc-500"}`}>{candidate.provider}</span>
        {accepted ? (
          <span className="rounded-full bg-emerald-400 px-2 py-0.5 text-[10px] font-black text-emerald-950">
            已采用
          </span>
        ) : null}
      </div>
      <div className="mt-2 text-sm font-black tracking-[-0.03em]">{candidate.title}</div>
      <p className={`mt-1 line-clamp-3 text-[12px] leading-5 ${selected ? "text-white/72" : "text-zinc-600"}`}>
        {candidate.framePlan}
      </p>
      <div className="mt-2.5 grid grid-cols-2 gap-1">
        <MiniScore label="角色" value={candidate.consistencyScore} active={selected} />
        <MiniScore label="连续" value={candidate.continuityScore} active={selected} />
      </div>
    </button>
  );
}

function ReferencePinDeck({ referencePackage }: { referencePackage: GenerationReferencePackage | null }) {
  const characterReferences =
    referencePackage?.characters.flatMap((character) =>
      character.references.map((reference) => ({
        id: `${character.id}:${reference.id}`,
        label: `${character.name} / ${reference.label}`,
        meta: reference.role,
        tone: referenceTone(reference.role),
      }))
    ) ?? [];
  const sceneReferences = [
    referencePackage?.scene?.background
      ? {
          id: referencePackage.scene.background.id,
          label: referencePackage.scene.background.label,
          meta: "scene-background",
          tone: referenceTone(referencePackage.scene.background.role),
        }
      : undefined,
    ...(referencePackage?.looseReferences.map((reference) => ({
      id: reference.id,
      label: reference.label,
      meta: reference.role,
      tone: referenceTone(reference.role),
    })) ?? []),
  ].filter(isPinDefined);

  return (
    <div className="rounded-[22px] border border-zinc-200 bg-white p-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-black tracking-[-0.03em] text-zinc-950">
          <Pin className="size-4 text-cyan-600" />
          候选旁参考图钉
        </h3>
        <Badge variant="outline" className="border-zinc-200 bg-zinc-50 text-zinc-500">
          pinned refs
        </Badge>
      </div>
      <div className="mt-3 grid gap-1.5 md:grid-cols-2">
        {[...characterReferences.slice(0, 4), ...sceneReferences.slice(0, 2)].map((pin) => (
          <PinRow key={pin.id} label={pin.label} meta={pin.meta} tone={pin.tone} />
        ))}
        {externalProductReferencePins.map((pin) => (
          <PinRow
            key={pin.uri}
            label={pin.label}
            meta={`${pin.source} · ${pin.role}`}
            tone="bg-[radial-gradient(circle_at_34%_30%,#fed7aa,transparent_28%),linear-gradient(135deg,#7c2d12,#111827)]"
            external
          />
        ))}
      </div>
      <p className="mt-3 text-[11px] leading-5 text-zinc-500">
        外部产品素材以 URL / 来源 / 用途登记为参考层；不落成本机自有资产，后续可替换为用户上传或授权素材。
      </p>
    </div>
  );
}

function TailFrameComparison({
  referencePackage,
  candidate,
}: {
  referencePackage: GenerationReferencePackage | null;
  candidate: QuickPickCandidate;
}) {
  const incomingFrame = referencePackage?.continuity.incomingFrame;

  return (
    <div className="rounded-[22px] border border-zinc-200 bg-white p-3">
      <h3 className="text-sm font-bold text-zinc-950">上镜尾帧对比</h3>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <FramePreview
          label="上镜尾帧"
          title={incomingFrame?.label ?? "本镜无上镜尾帧"}
          tone="bg-[radial-gradient(circle_at_42%_28%,#a7f3d0,transparent_20%),linear-gradient(135deg,#064e3b,#020617)]"
        />
        <FramePreview
          label="候选尾帧"
          title={candidate.tailFrameLabel}
          tone={candidate.accent}
        />
      </div>
      <div className="mt-3 rounded-2xl bg-zinc-50 p-3 text-[11px] leading-5 text-zinc-600">
        对比重点：人物手部 / 护栏方向 / 雨夜光源是否能接到下一镜；当前候选连续性 mock 分{" "}
        <span className="font-black text-zinc-950">{candidate.continuityScore}</span>。
      </div>
    </div>
  );
}

function PinRow({
  label,
  meta,
  tone,
  external = false,
}: {
  label: string;
  meta: string;
  tone: string;
  external?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-white bg-white p-2 shadow-sm">
      <div className={`size-9 shrink-0 rounded-2xl ${tone}`} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] font-medium text-zinc-950">{label}</div>
        <div className="flex items-center gap-1 truncate text-[11px] text-zinc-500">
          {external ? <ExternalLink className="size-3 shrink-0" /> : null}
          <span className="truncate">{meta}</span>
        </div>
      </div>
    </div>
  );
}

function FramePreview({ label, title, tone }: { label: string; title: string; tone: string }) {
  return (
    <div className="overflow-hidden rounded-2xl bg-white p-1.5">
      <div className={`h-20 rounded-[14px] ${tone}`} />
      <div className="mt-2 text-[10px] font-black uppercase tracking-[0.18em] text-zinc-400">{label}</div>
      <div className="mt-1 line-clamp-2 text-[11px] font-medium leading-4 text-zinc-700">{title}</div>
    </div>
  );
}

function ScorePill({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl bg-zinc-50 p-2.5">
      <div className="text-[11px] font-medium text-zinc-500">{label}</div>
      <div className="mt-1 text-xl font-black tracking-[-0.05em] text-zinc-950">{value}</div>
    </div>
  );
}

function MiniScore({ label, value, active }: { label: string; value: number; active: boolean }) {
  return (
    <div className={`rounded-xl px-2 py-1 text-[11px] ${active ? "bg-white/10 text-white/76" : "bg-white text-zinc-500"}`}>
      {label} <span className={active ? "font-black text-cyan-200" : "font-black text-zinc-950"}>{value}</span>
    </div>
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

function buildQuickPickCandidates(shot: StoryboardShot, round: number): QuickPickCandidate[] {
  return quickPickBlueprints.map((blueprint, index) => {
    const key = String.fromCharCode(65 + index);
    const roundOffset = (round - 1) * 3;
    const shotOffset = shot.index % 4;

    return {
      id: `${shot.id}:round-${round}:${key}`,
      key,
      title: blueprint.title,
      provider: blueprint.provider,
      route:
        shot.modelPreference === "auto"
          ? blueprint.route
          : `${shot.modelPreference.toUpperCase()} 指定 · ${blueprint.route}`,
      motion: blueprint.motion,
      framePlan: blueprint.framePlan,
      keep: blueprint.keep,
      risk: blueprint.risk,
      durationSeconds: shot.targetSeconds,
      consistencyScore: clampScore(blueprint.consistencyBase - roundOffset + shotOffset + index),
      continuityScore: clampScore(blueprint.continuityBase + roundOffset - shotOffset - index),
      accent: blueprint.accent,
      tailFrameLabel: `Shot ${shot.index.toString().padStart(2, "0")} 候选 ${key} 尾帧 · ${blueprint.keep}`,
    };
  });
}

function clampScore(value: number) {
  return Math.max(70, Math.min(98, value));
}

function isPinDefined<T>(value: T | undefined): value is T {
  return value !== undefined;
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

function formatBackendError(error: WorkspaceApiError) {
  const requestId = error.requestId ? ` requestId=${error.requestId}` : "";
  const code = error.code ? ` (${error.code})` : "";
  return `${error.message}${code}${requestId}`;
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

