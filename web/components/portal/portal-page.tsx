"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { ensureSession, getStoredUser, logout, type AuthUser } from "@/lib/auth/auth-client";
import { createCanvasProject } from "@/lib/zhiying/project-workspace-api";
import { openSession } from "@/lib/zhiying/studio-agent/client";
import { durationOptions, modelOptions, ratioOptions, buildCanvasHref } from "./portal-data";
import { LoginGateDialog, PublishDialog } from "./portal-dialogs";
import { PortalAgentSection } from "./portal-agent-section";
import { PortalAnnouncement } from "./portal-announcement";
import { PortalEntryCampaignModal } from "./portal-entry-campaign";
import { PortalEntrySection } from "./portal-entry-section";

import { PortalMobileHeader, PortalSidebar, PortalTopbar } from "./portal-navigation";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { isSafePortalAction, PortalApiError, publishWork, type CreationSkill, type PortalAction, type PublishWorkRequest, type PublishWorkResponse, type ShowcaseWorkCard } from "./portal-api";
import { ShowcaseWorkFeed } from "./showcase-work-feed";
import { WorkspaceProjectShelf } from "./workspace-project-shelf";
import { usePortalData } from "./use-portal-data";

export function PortalPage({ initialUser }: { initialUser?: AuthUser | null }) {
  const router = useRouter();
  const { summary, summaryState, summaryError, works, worksState, filter, reload, refreshWorks, appendWorks } = usePortalData();
  const [prompt, setPrompt] = useState("");
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [model, setModel] = useState<(typeof modelOptions)[number]["id"]>("auto");
  const [user, setUser] = useState<AuthUser | null>(initialUser ?? null);
  const [authReady, setAuthReady] = useState(Boolean(initialUser));
  const [loginOpen, setLoginOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishResult, setPublishResult] = useState<PublishWorkResponse | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  // 登录关卡：记录触发登录的待执行动作与回跳路径，登录成功后恢复，避免用户重复点击同一按钮。
  const pendingActionRef = useRef<(() => void) | null>(null);
  const authenticated = Boolean(user);
  const skills = summary?.skills ?? [];
  const selectedSkills = useMemo(() => skills.filter((skill) => selectedSkillIds.includes(skill.id)), [selectedSkillIds, skills]);
  const composer = summary?.composer ?? { enabled: true, placeholder: "请输入你的创作灵感，或从下方挑选一个 Skill 开始", maxLength: 500 };
  const summaryStateForUi = toUiState(summaryState);
  const worksRetry = useCallback(() => { if (summary) void refreshWorks(filter.categoryId, filter.query); else void reload(); }, [filter.categoryId, filter.query, refreshWorks, reload, summary]);

  // 首帧前播种：刷新后 token 内存已清，但用户档案缓存可同步读，避免登录态闪断（Flash of Logged-Out Content）。
  (typeof window === "undefined" ? useEffect : useLayoutEffect)(() => {
    const cached = getStoredUser();
    if (cached) { setUser(cached); setAuthReady(true); }
  }, []);

  useEffect(() => {
    let cancelled = false;
    ensureSession().then((current) => { if (!cancelled) { setUser((previous) => previous?.userId === current?.userId ? previous : current); setAuthReady(true); } }).catch(() => { if (!cancelled) { setUser(null); setAuthReady(true); } });
    return () => { cancelled = true; };
  }, []);

  const openLogin = useCallback(() => setLoginOpen(true), []);
  const closeLogin = useCallback(() => { pendingActionRef.current = null; setLoginOpen(false); }, []);
  // 未登录时记录待执行动作并打开登录；登录成功后由 onAuthenticated 恢复。已登录返回 false 表示放行。
  const gate = useCallback((run: () => void) => {
    if (authenticated) return false;
    pendingActionRef.current = run;
    openLogin();
    return true;
  }, [authenticated, openLogin]);
  // 发布弹窗内的「登录后上传/发布」也走 gate，登录后由 onAuthenticated 恢复发布意图。
  const requireLoginForPublish = useCallback(() => { gate(() => setPublishOpen(true)); }, [gate]);
  const openCreate = useCallback(() => { if (gate(() => router.push("/canvas?new=1"))) return; router.push("/canvas?new=1"); }, [gate, router]);
  const openProjects = useCallback(() => { if (gate(() => document.getElementById("projects")?.scrollIntoView({ behavior: "smooth", block: "start" }))) return; document.getElementById("projects")?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [gate]);
  const openSkills = useCallback(() => document.getElementById("skills")?.scrollIntoView({ behavior: "smooth", block: "start" }), []);
  const openPublish = useCallback(() => {
    const open = () => { setPublishOpen(true); setPublishError(null); setPublishResult(null); };
    if (gate(open)) return;
    open();
  }, [gate]);

  const handleSkillClick = useCallback((skill: CreationSkill) => {
    if (!skill.available) return false;
    setSelectedSkillIds((current) => current.includes(skill.id) ? current : [...current, skill.id]);
    return true;
  }, []);

  const handleAction = useCallback((action: PortalAction) => {
    if (!isSafePortalAction(action)) {
      setLaunchError("该入口暂不可用。请稍后重试。");
      return;
    }
    if (action.type === "skill") {
      const skill = skills.find((item) => item.id === action.ref);
      if (skill) handleSkillClick(skill);
      return;
    }
    if (action.type === "project") {
      const href = `/canvas?projectId=${encodeURIComponent(action.ref)}`;
      if (gate(() => router.push(href))) return;
      router.push(href);
      return;
    }
    if (action.type === "route") {
      // 精确 /canvas 沿用既有的「显式新建」语义。
      if (action.ref === "/canvas") return openCreate();
      // /canvas?flow=... 等入口卡片同样需要登录：走当前页登录关卡并保留原跳转，
      // 否则游客会被服务端重定向到整页 /login（离开当前页且丢失待执行动作）。
      if (action.ref.startsWith("/canvas")) {
        if (gate(() => router.push(action.ref))) return;
        router.push(action.ref);
        return;
      }
      router.push(action.ref);
      return;
    }
    window.open(action.ref, "_blank", "noopener,noreferrer");
  }, [gate, handleSkillClick, openCreate, router, skills]);

  const runGenerate = async () => {
    if (!prompt.trim() && !selectedSkillIds.length) return;
    setLaunching(true); setLaunchError(null);
    try {
      const title = (prompt.trim() || selectedSkills[0]?.name || "新建创作").replace(/\s+/gu, " ").slice(0, 60);
      const project = await createCanvasProject(title);
      const session = await openSession({ workspaceId: project.projectId, projectId: project.projectId, title: `${title} Agent`, selectedSkillIds });
      router.push(buildCanvasHref({ prompt, model, ratio: ratioOptions[0].id, duration: durationOptions[0].id, projectId: project.projectId, sessionId: session.id }));
    } catch (error) {
      setLaunchError(error instanceof Error ? error.message : "创作工作区创建失败，请稍后重试。");
    } finally {
      setLaunching(false);
    }
  };
  const handleGenerate = () => { if (gate(() => void runGenerate())) return; void runGenerate(); };

  // useCallback 稳定引用：WorkCard 按 id 记忆化依赖于此，追加/刷新时旧卡不重渲染。
  const handleProcess = useCallback((work: ShowcaseWorkCard) => { if (work.projectId && gate(() => router.push(`/canvas?projectId=${encodeURIComponent(work.projectId as string)}&readonly=1`))) return; if (work.projectId) router.push(`/canvas?projectId=${encodeURIComponent(work.projectId)}&readonly=1`); }, [gate, router]);
  const handleRemix = useCallback((work: ShowcaseWorkCard) => {
    const params = new URLSearchParams({ new: "1" });
    const seedPrompt = work.title.trim();
    if (seedPrompt) params.set("prompt", seedPrompt);
    const href = `/canvas?${params.toString()}`;
    if (gate(() => router.push(href))) return;
    router.push(href);
  }, [gate, router]);
  const handleProject = (project: { id: string }) => { const href = `/canvas?projectId=${encodeURIComponent(project.id)}`; if (gate(() => router.push(href))) return; router.push(href); };
  const handlePublish = async (request: PublishWorkRequest) => {
    setPublishing(true); setPublishError(null); setPublishResult(null);
    try {
      const result = await publishWork(request);
      setPublishResult(result);
      if (result.status === "published") {
        void refreshWorks(filter.categoryId, filter.query);
        setPublishOpen(false);
        setPublishResult(null);
      }
    } catch (error) {
      setPublishError(error instanceof PortalApiError ? error.message : "发布请求失败，请稍后重试。");
    } finally {
      setPublishing(false);
    }
  };

  const handleLogout = useCallback(async () => { await logout(); setUser(null); }, []);

  return <div className="portal-surface font-sans text-ink">
    {/* 首页环境背景：随内容滚动的顶部柔光 + 网格肌理，颜色由 --portal-ambient-* 主题 token 驱动。 */}
    <div aria-hidden="true" data-portal-ambient className="portal-ambient pointer-events-none absolute inset-0 -z-10" />
    <SidebarProvider style={{ "--sidebar-width": "14rem", "--sidebar-width-icon": "4.25rem" } as CSSProperties}>
      <PortalSidebar authReady={authReady} user={user} onOpenLogin={openLogin} onOpenCreate={openCreate} onOpenProjects={openProjects} onOpenSkills={openSkills} />
      <SidebarInset className="min-w-0 flex-1 bg-transparent">
        <PortalMobileHeader authReady={authReady} user={user} onOpenLogin={openLogin} onOpenProjects={openProjects} onOpenPublish={openPublish} onLogout={handleLogout} />
        <PortalTopbar authReady={authReady} user={user} onOpenLogin={openLogin} onOpenProjects={openProjects} onOpenPublish={openPublish} onLogout={handleLogout} />
        <PortalAnnouncement announcement={summary?.announcement} onAction={handleAction} />
        <div id="portal" className="mx-auto flex w-full max-w-[1480px] flex-col gap-12 px-5 pb-20 pt-6 sm:px-8 lg:px-10 lg:pt-8">
        <PortalEntrySection state={summaryStateForUi} banners={summary?.banners ?? []} onAction={handleAction} onCreateCanvas={openCreate} />

        <PortalAgentSection enabled={composer.enabled && !launching} placeholder={composer.placeholder} maxLength={composer.maxLength} prompt={prompt} model={model} skills={skills} selectedSkills={selectedSkills} onPromptChange={setPrompt} onModelChange={(value) => setModel(value as typeof model)} onSubmit={() => void handleGenerate()} onSkillClick={handleSkillClick} onSkillRemove={(skill) => setSelectedSkillIds((current) => current.filter((id) => id !== skill.id))} onViewSkills={openSkills} />
        {launchError ? <p className="-mt-6 text-center text-xs text-accent-danger" role="alert">{launchError}</p> : null}
        {summaryStateForUi === "error" ? <p className="-mt-6 text-center text-xs text-accent-danger" role="alert">{errorMessage(summaryError)}</p> : null}
        {authenticated ? <WorkspaceProjectShelf authenticated={authenticated} state={summaryStateForUi} projects={summary?.recentProjects ?? []} onOpenProject={handleProject} onCreateCanvas={openCreate} /> : null}
        <ShowcaseWorkFeed state={worksState} works={works} categories={summary?.categories ?? []} filter={filter} onSearch={(categoryId, query) => void refreshWorks(categoryId, query)} onLoadMore={() => void appendWorks()} onRetry={worksRetry} onProcess={handleProcess} onRemix={handleRemix} />
      </div>
      <footer id="footer" className="border-t border-line-soft px-5 py-8 text-xs text-ink-muted sm:px-8 lg:px-10"><div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3"><span>知影 · AI 影视创作工作台</span><nav className="flex gap-4" aria-label="页脚导航"><a href="#portal" className="-my-2 inline-flex items-center py-2 hover:text-ink">回到顶部</a><a href="/legal/privacy" className="-my-2 inline-flex items-center py-2 hover:text-ink">隐私政策</a><a href="/legal/terms" className="-my-2 inline-flex items-center py-2 hover:text-ink">用户协议</a></nav></div></footer>
      </SidebarInset>
    </SidebarProvider>
    <PortalEntryCampaignModal campaign={summary?.entryCampaign} onAction={handleAction} />
    <LoginGateDialog open={loginOpen} onClose={closeLogin} onAuthenticated={(current) => { setUser(current); setAuthReady(true); setLoginOpen(false); const next = pendingActionRef.current; pendingActionRef.current = null; if (next) next(); }} />
    <PublishDialog open={publishOpen} authenticated={authenticated} projects={summary?.recentProjects ?? []} submitting={publishing} result={publishResult} error={publishError} onClose={() => { setPublishOpen(false); setPublishResult(null); setPublishError(null); }} onRequireLogin={requireLoginForPublish} onSubmit={(request) => void handlePublish(request)} />
  </div>;
}

function toUiState(state: "idle" | "loading" | "ready" | "empty" | "error") {
  return state === "error" ? "error" : state === "empty" ? "empty" : state === "loading" || state === "idle" ? "loading" : "ready";
}

function errorMessage(error: unknown) {
  return error instanceof PortalApiError ? error.message : "首页接口没有返回可用数据，稍后可以重试。";
}
