"use client";

import { Heart, LoaderCircle, Plus, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  deleteCreativeCatalogItem,
  favoriteCreativeCatalogItem,
  kindLabel,
  listCreativeCatalog,
  listMineCreativeCatalog,
  listRecentCreativeCatalog,
  unfavoriteCreativeCatalogItem,
  type CreativeCatalogItem,
  type CreativeCatalogKind,
} from "@/lib/zhiying/creative-catalog-api";
import { CreativeStyleEditorModal } from "./creative-style-editor-modal";

type Tab = "square" | "favorite" | "recent" | "mine";

const TABS: Record<CreativeCatalogKind, Array<[Tab, string]>> = {
  effect: [["square", "特效广场"], ["favorite", "我的收藏"], ["recent", "最近使用"]],
  camera_move: [["square", "运镜广场"], ["favorite", "我的收藏"], ["recent", "我的运镜"]],
  style_preset: [["square", "风格广场"], ["favorite", "我的收藏"], ["recent", "最近使用"], ["mine", "我的风格"]],
  workbench_tool: [["square", "工具广场"], ["favorite", "我的收藏"], ["recent", "最近使用"]],
};

/**
 * 风格/特效/运镜广场 — 必须 portal 到 document.body。
 * 若挂在 Composer/画布 transform 层内，fixed 会变成「画布浮框」而非 viewport 模态。
 */
export function CreativeCatalogModal({
  open,
  kind,
  onClose,
  onSelect,
}: {
  open: boolean;
  kind: CreativeCatalogKind;
  onClose: () => void;
  onSelect: (item: CreativeCatalogItem) => void;
}) {
  const [tab, setTab] = useState<Tab>("square");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [items, setItems] = useState<CreativeCatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  const load = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setError(null);
    try {
      if (tab === "recent") {
        setItems(await listRecentCreativeCatalog(kind, 24));
      } else if (tab === "mine") {
        setItems(await listMineCreativeCatalog(kind));
      } else {
        const page = await listCreativeCatalog({
          kind,
          q: q.trim() || undefined,
          tag: tag || undefined,
          mine: tab === "favorite",
          page: 1,
          pageSize: 48,
        });
        setItems(page.items);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载失败");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [kind, open, q, tab, tag]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (open) { setTab("square"); setQ(""); setTag(null); }
  }, [kind, open]);

  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) for (const value of item.tags ?? []) set.add(value);
    return [...set].slice(0, 12);
  }, [items]);

  if (!open || !mounted) return null;

  async function toggleFavorite(item: CreativeCatalogItem) {
    try {
      if (item.favorited) await unfavoriteCreativeCatalogItem(item.id);
      else await favoriteCreativeCatalogItem(item.id);
      setItems((current) => current.map((row) => row.id === item.id ? { ...row, favorited: !row.favorited } : row));
    } catch (err) {
      setError(err instanceof Error ? err.message : "收藏失败");
    }
  }

  async function removeMine(item: CreativeCatalogItem) {
    if (!window.confirm(`删除风格「${item.name}」？`)) return;
    try {
      await deleteCreativeCatalogItem(item.id);
      setItems((current) => current.filter((row) => row.id !== item.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败");
    }
  }

  const tabDefs = TABS[kind] ?? TABS.style_preset;
  const searchPh = kind === "camera_move" ? "搜索运镜名称" : kind === "effect" ? "搜索特效名称" : kind === "workbench_tool" ? "搜索工具名称" : "搜索名称/作者";

  const ui = (
    <>
    <Dialog open onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        showCloseButton
        data-creative-catalog-modal
        className="flex max-h-[min(720px,88dvh)] w-[min(960px,94vw)] max-w-[960px] flex-col overflow-hidden rounded-[16px] border border-line-strong bg-surface-toolbar p-0 shadow-pop sm:max-w-[960px]"
      >
        <DialogTitle className="sr-only">{kindLabel(kind)}广场</DialogTitle>
        <header className="flex shrink-0 items-center gap-2 border-b border-line-soft py-2.5 pl-3 pr-11 sm:gap-3 sm:pl-4">
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            <Tabs value={tab} onValueChange={(next) => setTab(next as typeof tab)}>
              <TabsList className="h-auto gap-0.5 rounded-full bg-transparent p-0">
                {tabDefs.map(([id, label]) => (
                  <TabsTrigger key={id} value={id} className="rounded-full px-3 py-1.5 text-[13px] data-active:bg-surface-hover data-active:font-medium data-active:text-ink text-ink-muted hover:bg-surface-hover hover:text-ink-soft">
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
          <label className="relative hidden w-52 shrink-0 sm:block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-floor" />
            <input
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder={searchPh}
              className="h-9 w-full rounded-full border border-line-strong bg-surface-popover pl-8 pr-3 text-[12px] text-ink outline-none placeholder:text-ink-floor focus:border-line-strong"
            />
          </label>
          {kind === "style_preset" ? (
            <button
              type="button"
              className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-primary px-3.5 text-[12px] font-medium text-primary-foreground transition hover:opacity-90"
              onClick={() => setEditorOpen(true)}
              data-catalog-new-style
            >
              <Plus className="size-3.5" />新建风格
            </button>
          ) : null}
        </header>

        <div className="border-b border-line-soft px-3 py-2 sm:hidden">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-floor" />
            <input value={q} onChange={(event) => setQ(event.target.value)} placeholder={searchPh} className="h-9 w-full rounded-full border border-line-strong bg-surface-popover pl-8 pr-3 text-[12px] text-ink outline-none placeholder:text-ink-floor" />
          </label>
        </div>

        {tags.length ? (
          <div className="flex shrink-0 flex-wrap gap-1.5 border-b border-line-soft px-4 py-2">
            <button type="button" className={`rounded-full px-2.5 py-1 text-[11px] ${tag == null ? "bg-surface-hover text-ink" : "bg-surface-hover/50 text-ink-muted"}`} onClick={() => setTag(null)}>全部</button>
            {tags.map((value) => (
              <button key={value} type="button" className={`rounded-full px-2.5 py-1 text-[11px] ${tag === value ? "bg-surface-hover text-ink" : "bg-surface-hover/50 text-ink-muted"}`} onClick={() => setTag(value)}>{value}</button>
            ))}
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-auto p-4">
          {loading ? <div className="grid h-48 place-items-center text-ink-muted"><LoaderCircle className="size-5 animate-spin" /></div> : null}
          {error ? <p className="mb-3 text-[12px] text-red-300">{error}</p> : null}
          {!loading && !items.length ? <p className="grid h-48 place-items-center text-[13px] text-ink-floor">暂无内容</p> : null}
          {/* LibTV 截图 19：方卡网格；名称叠在卡片底部，不重复到卡外 */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 lg:gap-3">
            {items.map((item) => {
              const hasImage = Boolean(item.previewUri && !item.previewUri.startsWith("#"));
              const tone = item.previewUri?.startsWith("#") ? item.previewUri : "#2a2a2a";
              return (
                <article key={item.id} className="group relative">
                  <button
                    type="button"
                    className="relative block aspect-square w-full overflow-hidden rounded-[12px] border border-line-strong bg-surface-node text-left transition hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-line-strong"
                    style={hasImage ? undefined : { background: `linear-gradient(160deg, ${tone} 0%, #1a1a1a 100%)` }}
                    onClick={() => onSelect(item)}
                  >
                    {hasImage ? (
                      <img src={item.previewUri!} alt="" className="absolute inset-0 size-full object-cover" draggable={false} />
                    ) : null}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-2.5 pb-2.5 pt-8">
                      <div className="truncate text-center text-[13px] font-medium text-white drop-shadow">{item.name}</div>
                    </div>
                    {item.commercial ? (
                      <span className="absolute left-2 top-2 rounded bg-black/50 px-1.5 py-0.5 text-[10px] leading-none text-white/85">商用</span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    className="absolute right-1.5 top-1.5 z-10 grid size-7 place-items-center rounded-full bg-black/45 text-white/70 opacity-0 transition hover:bg-black/65 hover:text-ink group-hover:opacity-100 focus-visible:opacity-100"
                    aria-label={item.favorited ? "取消收藏" : "收藏"}
                    onClick={(event) => { event.stopPropagation(); void toggleFavorite(item); }}
                  >
                    <Heart className={`size-3.5 ${item.favorited ? "fill-rose-400 text-accent-danger" : ""}`} />
                  </button>
                  {tab === "mine" ? (
                    <button
                      type="button"
                      className="absolute left-1.5 top-1.5 z-10 grid size-7 place-items-center rounded-full bg-black/45 text-white/70 opacity-0 transition hover:bg-black/65 hover:text-accent-danger group-hover:opacity-100 focus-visible:opacity-100"
                      aria-label={`删除风格${item.name}`}
                      onClick={(event) => { event.stopPropagation(); void removeMine(item); }}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  ) : null}
                </article>
              );
            })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
    <CreativeStyleEditorModal
      open={editorOpen}
      onClose={() => setEditorOpen(false)}
      onCreated={(item) => {
        setTab("mine");
        // 已在「我的风格」时 setTab 是 no-op，不会触发 load，需手动插入新卡
        setItems((current) => (tab === "mine" ? [item, ...current] : current));
      }}
    />
    </>
  );

  return ui;
}
