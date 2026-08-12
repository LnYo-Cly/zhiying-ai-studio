# Portal 剩余区域对齐 spec（liblib 实测，2026-08-12）

> 基线 commit `0524e70`（hero 视频卡已完成）。本文档是并行 builder 的契约。
> 设计 token：暗色 `#141414`/`#161616`/卡 `#171b17`，字 `#f7f7f7`，强调青 `#09caf5`（= `var(--brand)`），次级字 `rgba(255,255,255,0.6)`。卡圆角 24px、内层 16px。媒体走 `/api/backend/api/v1/portal/assets/{assetId}`（匿名公开）。
> 共享文件归主编串行：`portal-page.tsx`（装配）、`portal-api.ts`（契约冻结，勿动）。

## 区域 1：长 banner（wide banner）— 新建
- **文件**：`web/components/portal/portal-wide-banner.tsx`（新）；`portal-page.tsx` 装配由主编做。
- **liblib 实测**：~8:1 宽 banner（`banner/*.webp`），横贯内容区。
- **结构**：圆角 16px 容器，`aspect-[8/1]`（移动端降为 `aspect-[2/1]`），内 `<img object-cover>` 或 autoplay `<video muted loop playsInline poster>`；hover 轻微 scale(1.01) + 渐变遮罩 + 标题。
- **数据**：props `{ items: { title, imageAssetId?, deliveryUrl?, posterSrc?, previewSrc?, action }[], onAction }`。先用本地 fixtures `/portal-fixtures/banner-long-1.webp`、`/portal-fixtures/banner-long-2.webp`（已 gitignore），缺失回退空。
- **交互模型**：static + hover。

## 区域 2：Skills 卡 — 改 `portal-skill-groups.tsx` + `portal-agent-section.tsx`
- **liblib 实测**：卡 358×125（桌面），radius 24px，hover `bg-nt-bg-overlay`，过渡 `0.1s cubic-bezier(0,0,0.2,1)`（color/bg/border）。封面 16:9（382×215）`object-cover`。分类标题（专业影视/商业广告/音乐MV）+ "共 N 个"。卡内有"使用 Skill"按钮。
- **结构**：左 16:9 封面（`iconAssetId` → 公开资产 URL）+ 右（名称 + 描述 + 作者 + 使用数 + 使用按钮）。按 `skill.category` 分组，每组标题 + 计数。
- **数据**：`summary.skills`（`SkillResponseDTO`：id/name/iconAssetId/description/category/priceCredits/available）。封面 URL = `/api/backend/api/v1/portal/assets/{iconAssetId}`。
- **交互**：hover 背景过渡 0.1s；"使用 Skill" → 触发 composer（已有 handleSkillClick）。
- **响应式**：桌面横向滚动；移动单列。

## 区域 3：画廊交互 — 改 `showcase-work-feed.tsx`（可拆 `showcase-work-card.tsx`）
- **liblib 实测**：卡 hover → 封面 scale + 底部渐变遮罩 + "查看创作过程"按钮从 `opacity-0 max-w-0` 滑入，过渡 `0.2s cubic-bezier(0.4,0,0.2,1) 0.15s`。
- **结构**：封面（`coverAssetId` → 公开 URL）`object-cover`，hover `group-hover:scale-[1.03]`；遮罩 `bg-gradient-to-t from-black/50`；"查看创作过程"按钮默认 `opacity-0 translate-x-2`，hover `opacity-100 translate-x-0`。
- **数据**：`works[]`（`WorkCardResponseDTO`：coverAssetId/authorDisplayName/authorAvatarAssetId/metrics{views,likes,processCount}/processAvailable/projectId）。
- **交互**：点"查看创作过程"（`processAvailable` 为真时）→ `/canvas?projectId={projectId}&readonly=1`。点赞/作者已有。
- **响应式**：桌面多列网格，移动 1-2 列。

## 区域 4：倒计时 + 全局动效 — 改 `portal-announcement.tsx` + `globals.css`
- **liblib 实测**：顶部活动条倒计时实时（"X 天 X 时 X 分 X 秒"，每秒 tick）。
- **结构**：`portal-announcement` 接收一个目标时间戳（或剩余秒数），`useEffect` setInterval(1000) 每秒计算天/时/分/秒并渲染；到点停止。
- **globals.css**：补全局卡 hover 过渡 token（`--ease-out: cubic-bezier(0,0,0.2,1)`），收口散落 transition。只此区域改 globals.css。

## 并行规则
- 各 builder 只改自己被分配的文件，**不碰** `portal-page.tsx`、`portal-api.ts`、他人的文件。
- `globals.css` 只由区域 4 改。
- 装配（portal-page.tsx 接入 WideBanner/Skills）+ 最终 `npm run build` 由主编合并后统一做。
- 知影自己的占位文案/数据；媒体槽位接好，真实素材后换。
