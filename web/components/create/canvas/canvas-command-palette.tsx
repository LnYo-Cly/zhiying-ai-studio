"use client";

import { useEffect } from "react";
import {
  BookOpen,
  Bot,
  Clapperboard,
  Download,
  FileText,
  Film,
  History as HistoryIcon,
  Image as ImageIcon,
  LayoutGrid,
  Library,
  Maximize2,
  Music2,
  Plus,
  Scissors,
  Sparkles,
  Upload,
  UserRound,
  Video,
  Workflow,
} from "lucide-react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import type { WorkflowNode, WorkflowNodeId, WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import type { WorldbookEntry } from "@/lib/zhiying/worldbook-model";
import type { WorkspaceView } from "../workspace-shell";
import { nodeKindMeta } from "./canvas-types";

const QUICK_ADD_NODES: ReadonlyArray<{ kind: WorkflowNodeKind; label: string; keywords: string }> = [
  { kind: "character", label: "角色卡", keywords: "character role cast 人物" },
  { kind: "scene", label: "场景卡", keywords: "scene location background 地点" },
  { kind: "script", label: "剧本分镜板", keywords: "script storyboard drama 剧本" },
  { kind: "image", label: "图片节点", keywords: "image frame keyframe 图片" },
  { kind: "video", label: "视频节点", keywords: "video i2v clip 视频" },
  { kind: "audio", label: "音频 / 配音节点", keywords: "audio voice bgm 音乐" },
  { kind: "text", label: "文本节点", keywords: "text prompt note 提示词" },
  { kind: "director", label: "3D 导演台", keywords: "director 3d camera 机位" },
  { kind: "smart-clip", label: "智能剪辑成片", keywords: "smart-clip timeline 剪辑" },
];

export function CanvasCommandPalette({
  open,
  onOpenChange,
  nodes,
  worldbookEntries,
  readOnly,
  onLocateNode,
  onSelectWorldbookEntry,
  onChangeView,
  onToggleAgent,
  onInsertNode,
  onFitCanvas,
  onOrganizeCanvas,
  onExportWorkflow,
  onImportWorkflow,
  onOpenHistory,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nodes: readonly WorkflowNode[];
  worldbookEntries: readonly WorldbookEntry[];
  readOnly?: boolean;
  onLocateNode: (nodeId: WorkflowNodeId) => void;
  onSelectWorldbookEntry: (entryId: string) => void;
  onChangeView: (view: WorkspaceView) => void;
  onToggleAgent: () => void;
  onInsertNode?: (kind: WorkflowNodeKind) => void;
  onFitCanvas: () => void;
  onOrganizeCanvas?: () => void;
  onExportWorkflow: () => void;
  onImportWorkflow?: () => void;
  onOpenHistory: () => void;
}) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange]);

  const run = (action: () => void) => {
    onOpenChange(false);
    action();
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="命令面板"
      description="搜索节点、世界书条目、视图与画布命令"
    >
      <Command>
        <CommandInput placeholder="搜索节点、世界书条目或画布命令…" />
        <CommandList>
          <CommandEmpty>未找到匹配的节点或命令。</CommandEmpty>

          {nodes.length > 0 ? (
            <CommandGroup heading="跳转到节点">
              {nodes.map((node) => {
                const label = nodeKindMeta[node.kind as WorkflowNodeKind]?.label ?? node.kind;
                return (
                  <CommandItem
                    key={node.id}
                    value={`${node.title} ${label} ${node.kind}`}
                    onSelect={() => run(() => onLocateNode(node.id))}
                  >
                    <NodeKindIcon kind={node.kind} />
                    <span className="truncate">{node.title}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{label}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          ) : null}

          {worldbookEntries.length > 0 ? (
            <>
              {nodes.length > 0 ? <CommandSeparator /> : null}
              <CommandGroup heading="世界书条目">
                {worldbookEntries.map((entry) => (
                  <CommandItem
                    key={entry.id}
                    value={`世界书 ${entry.title} ${entry.summary} ${entry.tags.join(" ")}`}
                    onSelect={() => run(() => onSelectWorldbookEntry(entry.id))}
                  >
                    <BookOpen className="size-4 text-muted-foreground" />
                    <span className="truncate">{entry.title}</span>
                    {entry.summary ? (
                      <span className="ml-auto max-w-[180px] truncate text-xs text-muted-foreground">{entry.summary}</span>
                    ) : null}
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          ) : null}

          <CommandSeparator />
          <CommandGroup heading="切换视图">
            <CommandItem value="切换工作流视图 workflow canvas" onSelect={() => run(() => onChangeView("workflow"))}>
              <Workflow className="size-4" /> 工作流画布
            </CommandItem>
            <CommandItem value="切换故事板视图 storyboard" onSelect={() => run(() => onChangeView("storyboard"))}>
              <LayoutGrid className="size-4" /> 故事板视图
            </CommandItem>
            <CommandItem value="切换剪辑时间线视图 editing timeline" onSelect={() => run(() => onChangeView("editing"))}>
              <Scissors className="size-4" /> 多轨剪辑视图
            </CommandItem>
            <CommandItem value="切换世界书视图 worldbook" onSelect={() => run(() => onChangeView("worldbook"))}>
              <Library className="size-4" /> 世界书视图
            </CommandItem>
            <CommandItem value="开关 Agent 助手面板 chat" onSelect={() => run(onToggleAgent)}>
              <Bot className="size-4" /> 切换 Agent 面板
            </CommandItem>
          </CommandGroup>

          {!readOnly && onInsertNode ? (
            <>
              <CommandSeparator />
              <CommandGroup heading="新建节点">
                {QUICK_ADD_NODES.map((item) => (
                  <CommandItem
                    key={item.kind}
                    value={`新建 添加 ${item.label} ${item.keywords}`}
                    onSelect={() => run(() => onInsertNode(item.kind))}
                  >
                    <Plus className="size-4" /> 添加{item.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          ) : null}

          <CommandSeparator />
          <CommandGroup heading="画布与便携包操作">
            <CommandItem value="适配全画布 fit canvas zoom" onSelect={() => run(onFitCanvas)}>
              <Maximize2 className="size-4" /> 适配全画布
              <CommandShortcut>Ctrl+2</CommandShortcut>
            </CommandItem>
            {!readOnly && onOrganizeCanvas ? (
              <CommandItem value="自动整理布局 organize layout" onSelect={() => run(onOrganizeCanvas)}>
                <Sparkles className="size-4" /> 自动整理布局
                <CommandShortcut>Alt+Shift+F</CommandShortcut>
              </CommandItem>
            ) : null}
            <CommandItem value="导出工作流便携包 export zhiying json" onSelect={() => run(onExportWorkflow)}>
              <Download className="size-4" /> 导出工作流（.zhiying.json）
            </CommandItem>
            {!readOnly && onImportWorkflow ? (
              <CommandItem value="导入工作流便携包 import zhiying json" onSelect={() => run(onImportWorkflow)}>
                <Upload className="size-4" /> 导入工作流（.zhiying.json）
              </CommandItem>
            ) : null}
            <CommandItem value="历史与动态 history versions" onSelect={() => run(onOpenHistory)}>
              <HistoryIcon className="size-4" /> 历史与动态
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}

function NodeKindIcon({ kind }: { kind: WorkflowNode["kind"] }) {
  if (kind === "character") return <UserRound className="size-4 text-muted-foreground" />;
  if (kind === "image") return <ImageIcon className="size-4 text-muted-foreground" />;
  if (kind === "video") return <Video className="size-4 text-muted-foreground" />;
  if (kind === "audio") return <Music2 className="size-4 text-muted-foreground" />;
  if (kind === "script") return <Clapperboard className="size-4 text-muted-foreground" />;
  if (kind === "smart-clip") return <Film className="size-4 text-muted-foreground" />;
  return <FileText className="size-4 text-muted-foreground" />;
}
