"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { FolderPlus, LoaderCircle, LogOut, Sparkles, Upload } from "lucide-react";

import { getStoredUser, logout, type AuthError, type AuthUser } from "@/lib/auth/auth-client";
import {
  createAsset,
  createProject,
  listAssets,
  listProjects,
  uploadAssetFile,
  type Asset,
  type Project,
} from "@/lib/zhiying/project-api";

const ASSET_TYPES = [
  { value: "character", label: "角色卡" },
  { value: "scene", label: "场景卡" },
  { value: "reference", label: "参考图" },
  { value: "prop", label: "道具" },
];

export function ProjectsPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assetName, setAssetName] = useState("");
  const [assetType, setAssetType] = useState("character");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const selected = useMemo(
    () => projects.find((project) => project.projectId === selectedId) ?? null,
    [projects, selectedId]
  );

  useEffect(() => {
    setUser(getStoredUser());
    void bootstrap();
  }, []);

  async function bootstrap() {
    setLoading(true);
    setError("");
    try {
      const rows = await listProjects();
      setProjects(rows);
      if (rows[0]) {
        setSelectedId(rows[0].projectId);
        setAssets(await listAssets(rows[0].projectId));
      }
    } catch (err) {
      setError(formatError(err as AuthError));
    } finally {
      setLoading(false);
    }
  }

  async function selectProject(projectId: string) {
    setSelectedId(projectId);
    setError("");
    setMessage("");
    try {
      setAssets(await listAssets(projectId));
    } catch (err) {
      setError(formatError(err as AuthError));
    }
  }

  async function handleCreateProject(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) {
      setError("请输入项目名称。");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const project = await createProject({
        title: title.trim(),
        description: description.trim() || undefined,
      });
      setTitle("");
      setDescription("");
      setProjects((current) => [project, ...current]);
      setSelectedId(project.projectId);
      setAssets([]);
      setMessage(`已创建项目：${project.title}`);
    } catch (err) {
      setError(formatError(err as AuthError));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateAsset(event: FormEvent) {
    event.preventDefault();
    if (!selected) {
      setError("请先选择或创建一个项目。");
      return;
    }
    if (!assetName.trim()) {
      setError("请输入资产名称。");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const asset = await createAsset(selected.projectId, {
        type: assetType,
        name: assetName.trim(),
      });
      let finalAsset = asset;
      if (file) {
        const uploaded = await uploadAssetFile(selected.projectId, asset.assetId, file);
        finalAsset = {
          ...asset,
          files: [...(asset.files ?? []), uploaded],
          storageUri: uploaded.storageUri,
        };
      }
      setAssets((current) => [finalAsset, ...current]);
      setAssetName("");
      setFile(null);
      setMessage(`已创建资产：${finalAsset.name}`);
    } catch (err) {
      setError(formatError(err as AuthError));
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await logout();
    window.location.href = "/login";
  }

  return (
    <main className="min-h-screen bg-[#f3f0eb] text-[#202328]">
      <header className="border-b border-[#e4dfd7] bg-[#fbfaf8]/60 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <Link href="/" className="inline-flex items-center gap-2 text-xl font-black tracking-[-0.08em]">
            <span className="grid size-9 place-items-center rounded-[12px] bg-[#202328] text-white">
              <Sparkles className="size-4" />
            </span>
            知影
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-[#73777c] sm:inline">{user?.email ?? "已登录"}</span>
            <Link href="/canvas" className="rounded-[9px] border border-[#ddd9d2] px-3 py-2 font-bold hover:border-[#b7dfe0] hover:text-[#0e8186]">
              打开画布
            </Link>
            <button type="button" onClick={handleLogout} className="inline-flex items-center gap-1 rounded-[9px] bg-[#202328] px-3 py-2 font-bold text-white">
              <LogOut className="size-4" />
              退出
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-5 px-5 py-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <section className="rounded-[16px] border border-[#e4dfd7] bg-[#fbfaf8] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h1 className="text-sm font-black">我的项目</h1>
            <span className="text-xs text-[#8f9498]">{projects.length}</span>
          </div>
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-[#73777c]">
              <LoaderCircle className="size-4 animate-spin" />
              加载中…
            </div>
          ) : projects.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#8f9498]">还没有项目，先创建一个。</p>
          ) : (
            <ul className="space-y-2">
              {projects.map((project) => (
                <li key={project.projectId}>
                  <button
                    type="button"
                    onClick={() => void selectProject(project.projectId)}
                    className={`w-full rounded-[12px] border px-3 py-3 text-left transition ${
                      selectedId === project.projectId
                        ? "border-[#9ed9d7] bg-[#eef9f8]"
                        : "border-[#ece7df] bg-white hover:border-[#cfe8e6]"
                    }`}
                  >
                    <div className="truncate text-sm font-black">{project.title}</div>
                    <div className="mt-1 truncate text-[11px] text-[#8f9498]">{project.projectId}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-5">
          <form onSubmit={handleCreateProject} className="rounded-[16px] border border-[#e4dfd7] bg-[#fbfaf8] p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-black">
              <FolderPlus className="size-4 text-[#0e8186]" />
              创建项目
            </div>
            <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr_auto]">
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="项目名称"
                className="h-11 rounded-[10px] border border-[#ddd9d2] bg-white px-3 text-sm outline-none focus:border-[#0e8186]"
              />
              <input
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="简介（可选）"
                className="h-11 rounded-[10px] border border-[#ddd9d2] bg-white px-3 text-sm outline-none focus:border-[#0e8186]"
              />
              <button
                type="submit"
                disabled={busy}
                className="h-11 rounded-[10px] bg-[#202328] px-4 text-sm font-black text-white disabled:opacity-60"
              >
                创建
              </button>
            </div>
          </form>

          <div className="rounded-[16px] border border-[#e4dfd7] bg-[#fbfaf8] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-black">{selected ? selected.title : "项目资产"}</h2>
                <p className="mt-1 text-xs text-[#8f9498]">
                  {selected ? `${selected.projectId} · ${assets.length} 个资产` : "选择左侧项目后可创建资产"}
                </p>
              </div>
              {selected ? (
                <Link
                  href={`/canvas?projectId=${encodeURIComponent(selected.projectId)}`}
                  className="rounded-[9px] border border-[#ddd9d2] px-3 py-2 text-xs font-bold hover:border-[#b7dfe0] hover:text-[#0e8186]"
                >
                  进入画布
                </Link>
              ) : null}
            </div>

            <form onSubmit={handleCreateAsset} className="grid gap-3 rounded-[12px] border border-dashed border-[#d9d3c8] bg-white/70 p-3 md:grid-cols-[140px_1fr_1fr_auto]">
              <select
                value={assetType}
                onChange={(event) => setAssetType(event.target.value)}
                className="h-11 rounded-[10px] border border-[#ddd9d2] bg-white px-3 text-sm outline-none focus:border-[#0e8186]"
              >
                {ASSET_TYPES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
              <input
                value={assetName}
                onChange={(event) => setAssetName(event.target.value)}
                placeholder="资产名称"
                className="h-11 rounded-[10px] border border-[#ddd9d2] bg-white px-3 text-sm outline-none focus:border-[#0e8186]"
              />
              <label className="flex h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-[#ddd9d2] bg-white px-3 text-sm text-[#73777c]">
                <Upload className="size-4" />
                <span className="truncate">{file ? file.name : "上传文件（可选）"}</span>
                <input
                  type="file"
                  className="hidden"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
              </label>
              <button
                type="submit"
                disabled={busy || !selected}
                className="h-11 rounded-[10px] bg-[#0e8186] px-4 text-sm font-black text-white disabled:opacity-60"
              >
                添加资产
              </button>
            </form>

            <div className="mt-4 space-y-2">
              {assets.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#8f9498]">暂无资产。先创建角色卡或场景卡。</p>
              ) : (
                assets.map((asset) => (
                  <div key={asset.assetId} className="rounded-[12px] border border-[#ece7df] bg-white px-3 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-black">{asset.name}</div>
                        <div className="mt-1 text-[11px] text-[#8f9498]">
                          {asset.type} · {asset.status} · {asset.assetId}
                        </div>
                      </div>
                      <div className="text-[11px] text-[#73777c]">
                        {asset.files?.length ? `${asset.files.length} 个文件` : "无文件"}
                      </div>
                    </div>
                    {asset.files?.length ? (
                      <ul className="mt-2 space-y-1 text-[11px] text-[#5d7779]">
                        {asset.files.map((item) => (
                          <li key={item.fileId} className="truncate">
                            {item.kind}: {item.originalFilename} ({item.sizeBytes} B)
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>

          {error ? <p className="rounded-[12px] bg-[#fff0ed] px-3 py-2 text-sm text-[#b4493f]">{error}</p> : null}
          {message ? <p className="rounded-[12px] bg-[#eaf8f7] px-3 py-2 text-sm text-[#277579]">{message}</p> : null}
        </section>
      </div>
    </main>
  );
}

function formatError(error: AuthError) {
  const suffix = error.requestId ? `（requestId: ${error.requestId}）` : "";
  return `${error.message || "请求失败"}${suffix}`;
}
