"use client";

import { Heart, LoaderCircle, Search, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  favoriteCreativeCatalogItem,
  kindLabel,
  listCreativeCatalog,
  listRecentCreativeCatalog,
  unfavoriteCreativeCatalogItem,
  type CreativeCatalogItem,
  type CreativeCatalogKind,
} from "@/lib/zhiying/creative-catalog-api";

type Tab = "square" | "favorite" | "recent";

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

  const load = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    setError(null);
    try {
      if (tab === "recent") {
        setItems(await listRecentCreativeCatalog(kind, 24));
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
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, open]);

  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) for (const value of item.tags ?? []) set.add(value);
    return [...set].slice(0, 12);
  }, [items]);

  if (!open) return null;

  async function toggleFavorite(item: CreativeCatalogItem) {
    try {
      if (item.favorited) await unfavoriteCreativeCatalogItem(item.id);
      else await favoriteCreativeCatalogItem(item.id);
      setItems((current) => current.map((row) => row.id === item.id ? { ...row, favorited: !row.favorited } : row));
    } catch (err) {
      setError(err instanceof Error ? err.message : "收藏失败");
    }
  }

  return (
    <div className="fixed inset-0 z-[602] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={`${kindLabel(kind)}目录`} data-creative-catalog-modal>
      <div className="flex h-[min(820px,92dvh)] w-[min(1100px,96vw)] flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface-toolbar shadow-[0_24px_80px_rgba(0,0,0,.45)]">
        <header className="flex items-center gap-3 border-b border-line-soft px-4 py-3">
          <h2 className="text-[15px] font-semibold text-ink">{kindLabel(kind)}广场</h2>
          <div className="flex rounded-lg bg-white/5 p-0.5 text-[12px]">
            {([["square", "广场"], ["favorite", "我的收藏"], ["recent", "最近使用"]] as const).map(([id, label]) => (
              <button key={id} type="button" className={`rounded-md px-2.5 py-1 ${tab === id ? "bg-white/15 text-white" : "text-[#919191]"}`} onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>
          <div className="relative ml-auto w-56">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-[#777c85]" />
            <input value={q} onChange={(event) => setQ(event.target.value)} placeholder="搜索名称/作者" className="h-8 w-full rounded-lg border border-line-soft bg-black/20 pl-7 pr-2 text-[12px] text-ink outline-none placeholder:text-[#525252]" />
          </div>
          <button type="button" className="grid size-8 place-items-center rounded-lg text-[#919191] hover:bg-white/10 hover:text-white" onClick={onClose} aria-label="关闭"><X className="size-4" /></button>
        </header>
        {tags.length ? (
          <div className="flex flex-wrap gap-1.5 border-b border-line-soft px-4 py-2">
            <button type="button" className={`rounded-full px-2.5 py-1 text-[11px] ${tag == null ? "bg-white/15 text-white" : "bg-white/5 text-[#919191]"}`} onClick={() => setTag(null)}>全部</button>
            {tags.map((value) => (
              <button key={value} type="button" className={`rounded-full px-2.5 py-1 text-[11px] ${tag === value ? "bg-white/15 text-white" : "bg-white/5 text-[#919191]"}`} onClick={() => setTag(value)}>{value}</button>
            ))}
          </div>
        ) : null}
        <div className="min-h-0 flex-1 overflow-auto p-4">
          {loading ? <div className="grid h-40 place-items-center text-[#919191]"><LoaderCircle className="size-5 animate-spin" /></div> : null}
          {error ? <p className="mb-3 text-[12px] text-[#fca5a5]">{error}</p> : null}
          {!loading && !items.length ? <p className="grid h-40 place-items-center text-[13px] text-[#777c85]">暂无内容</p> : null}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((item) => (
              <article key={item.id} className="group overflow-hidden rounded-xl border border-line-soft bg-black/20">
                <button type="button" className="block w-full text-left" onClick={() => onSelect(item)}>
                  <div className="relative aspect-[4/3] w-full" style={{ background: item.previewUri?.startsWith("#") ? `linear-gradient(135deg, ${item.previewUri}, #111)` : undefined }}>
                    {item.previewUri && !item.previewUri.startsWith("#") ? (
                      <img src={item.previewUri} alt="" className="size-full object-cover" />
                    ) : (
                      <div className="absolute inset-0 grid place-items-center text-[13px] font-medium text-white/80">{item.name}</div>
                    )}
                    {item.commercial ? <span className="absolute left-2 top-2 rounded bg-black/50 px-1.5 py-0.5 text-[10px] text-white/90">商用</span> : null}
                  </div>
                  <div className="space-y-1 p-2.5">
                    <div className="truncate text-[13px] font-medium text-ink">{item.name}</div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#777c85]">
                      <span className="truncate">{item.authorName}</span>
                      <span className="shrink-0 tabular-nums">{formatUsage(item.usageCount)}</span>
                    </div>
                  </div>
                </button>
                <div className="flex justify-end px-2 pb-2">
                  <button type="button" className="grid size-7 place-items-center rounded-md text-[#919191] hover:bg-white/10 hover:text-white" aria-label={item.favorited ? "取消收藏" : "收藏"} onClick={() => { void toggleFavorite(item); }}>
                    <Heart className={`size-3.5 ${item.favorited ? "fill-rose-400 text-rose-400" : ""}`} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function formatUsage(count: number) {
  if (count >= 10000) return `${(count / 10000).toFixed(1)}w`;
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k`;
  return String(count);
}
