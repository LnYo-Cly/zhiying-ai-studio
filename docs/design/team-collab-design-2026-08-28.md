# 团队协作系统设计（2026-08-28，r2 含三轮拷问修订）

目标：多人共同操作画布、项目，一起完成短剧创作。
调研基线：5 路并行调研（Figma/tldraw/Excalidraw/Miro 协作架构、Yjs/CRDT 选型、国内外 10 家 AI 短剧平台、zhiying 代码现状）+ 三轮对抗拷问（30 条修订已整合）。
与 git 的关系：本设计是「多人在线文档」族（Figma/Google Docs：服务器权威+实时同步+自动合并），不是 git（离线+分支+人工合并）。借了 git 两件事：append-only op log、版本历史。创作上的"分支"由 1:N generations 候选承载。

## 0. 结论（TL;DR）

**三阶段走：权限共享 → 实时画布 → 协作礼仪。技术路线 = Figma 模式（纯 Java 自定义 op 广播协议 + 字段级 LWW + presence），不引入 CRDT/Yjs。**

| 阶段 | 交付 | 用户价值 |
|---|---|---|
| P0 权限地基 | project_member 三角色 + DAO 成员判定 + 生成去重/并发闸门 + 跨账号隔离 | 项目可分享；同镜并发生成只扣一份；**不静默丢数据**（冲突有提示） |
| P1 实时画布 | WebSocket op 广播 + 字段级 LWW + presence（光标/选区/头像/follow） | 两人同画布同时拖节点、改分镜、看对方在干嘛 |
| P2 协作礼仪 | follow/带到我这里、节点锁、通知中心、画布评论、分享链接、版本历史 | 导演评审分镜、定稿防误改、异步感知 |

P0 阶段两人同时编辑仍是「整文档 PUT + 409 手动二选一」兜底——交付物是**不静默丢数据 + 「他人也在编辑」提示**，真正的互不干扰要等 P1 op 通道。

## 1. 竞品协作格局（为什么这是差异化机会）

| 平台 | 协作能力 |
|---|---|
| 即梦 | 无多人（官方"协作"指人机协作） |
| 可灵/海螺/Pika/Krea/Higgsfield/Invideo | 无 |
| Google Flow | 资产级链接分享（可 remix），无实时 |
| Runway | Workspace 共享参考图库，无实时 |
| 剪映企业版 | 团队云空间 + "团队脚本"多人分工填报（非实时） |
| 天工 SkyProduction | 分级账号权限 + 算力成本数据中心（非实时） |
| **LTX Studio** | **唯一做全：owner/editor/viewer + 实时协作 + 版本追踪** |

国内验证过的是「权限 + 结构化分工」，国际只有 LTX 做了实时。**画布本身就是天然多用户载体——实时协作是 zhiying 可以甩开国内一整代的点。**

## 2. 技术选型裁决：为什么不是 Yjs/CRDT

1. **纯 Java 自定义广播（Figma 模式）✅ 采用**
   - Figma 至今的生产方案：服务器权威定序、属性级 last-write-wins、无时间戳、乐观更新+冲突丢弃防闪烁。Excalidraw 同路径（version+nonce 决胜）。
   - 画布节点是粗粒度对象，同节点同属性并发罕见，正落在 LWW 甜区。
   - **零新运行时**：Spring Security/部署/监控全复用；op 落库即持久化，JSON 可读可补数据。
   - **保住后端语义资产**：生成管线、@引用、Admin 都要读节点语义——Yjs 会把真相塞进只有前端能解读的二进制 blob。
2. **Java 承载 Yjs ❌**：yjs4j 无 LICENSE（商用法律风险）、8 stars 单点维护；GraalJS 嵌入属实验路径；盲中继虽协议可行（y-protocols 两字节判别），但节点级权限做不到、现有 DDD 持久层被架空。
3. **Hocuspocus（Node sidecar）⏸ 留作局部备选**：仅当「剧本正文需要字符级多人共写」成为硬需求时，为剧本编辑器单独起房间（文档级非画布级）。

明确接受的边界：同节点同属性并发 = 一方胜出（UI 提示即可）；无长离线合并；多人 undo 不做全局（本地 undo，收到远端更新清栈——Excalidraw 取舍）。

## 3. 现状基线（接缝点）

**直接可用：**
- `WorkflowDocument` = 扁平 nodes+edges JSON，`studio_project_workspace.document_json` 整树存取，revision CAS 乐观锁 + 前端 409 冲突 UI 已跑通
- **`WorkspaceOp` 纯函数 op 层已存在**（add-node/delete-node/update-node/reconnect-edge/...），人/Agent/opening 三路共用同一写面——天然的协作 op 词汇表
- SSE 基建完整（Sa-Token 鉴权、指数退避重连、Last-Event-ID 续传）
- 生成状态按 `content.submissionId` 轮询，天然跨用户可发现
- `operations_feature_flag` 表已存在——协作总开关挂这里，事故时可整体回落单人模式

**必须重构：**
- 整文档 2MiB PUT + 450ms 防抖全量替换 → 两人编辑 = 409 互顶（P1 op 端点解决）
- `owner_user_id = ?` 硬过滤贯穿全部 DAO（P0 面积最大的一刀）
- 画布状态单客户端 useState + localStorage 影子，散落直改需收敛到 op 通道
- 生成幂等键 `(user_id, client_request_id)`：两人同镜各点一次 = **双倍扣积分**（P0 修）
- localStorage key `zhiying:m1:workflow:v1:{projectId}` **不含 userId**——同浏览器换账号会用 A 的身份把 B 的旧态写进服务器（P0 修，上线即触发的数据污染）

## 4. P0：权限地基

### 4.1 数据模型（V41）

```sql
create table project_member (
  id bigint primary key,
  project_id bigint not null references studio_project(id),
  user_id bigint not null references identity_user(id),
  role varchar(16) not null,            -- owner | editor | viewer
  invited_by bigint,
  created_at timestamptz not null default now(),
  unique(project_id, user_id)
);
-- owner 冗余一行 owner 角色，单表判定
create or replace view v_project_access as
select p.id as project_id, p.owner_user_id as user_id, 'owner' from studio_project p
union all select project_id, user_id, role from project_member;
```

不做 team/org 实体（YAGNI）：单项目拉人先跑通；将来加 team 层时 project 归属可迁移、member 归并。邀请 MVP = owner 输入已有账号邮箱直接加人（不做邮件令牌；冷启动团队先忍）。

### 4.2 DAO 判定改造

所有 `findOwned(projectId, userId)` 改走 `requireAccess(projectId, userId, minRole)`：viewer 只读（写接口 403）、editor 可写不可管理成员、owner 全权。角色序 owner > editor > viewer。改造面：IProjectDao、ProjectWorkspaceCaseImpl、ComposerGenerationCaseImpl、资产投递/查询（HMAC 签名对 viewer 只放行 GET）。「我的项目列表」保留 findOwned 语义（=我 owner 的）+「参与的项目」新查询（v_project_access 里非 owner 行）。

### 4.3 计费模型（最小决策）

**按操作者个人积分扣费**——现状即如此（tryFreeze 按 user_id），保持不变，但 UI 必须明示「本次生成从你的余额扣」。团队池/项目池后置（P2 之后）。渠道 API key 是全局共享实例（ProviderSeeder 注入），团队共用限额：生成面板显示渠道当日余量（从 provider 定价/限额配置读）。

### 4.4 生成去重 + 并发闸门（V42，防双倍扣费）

```sql
alter table composer_submission add column shot_node_id varchar(64);
create unique index uq_shot_active_generation
  on composer_submission (project_id, shot_node_id)
  where status in ('submitted','running');
-- 存量回填：从 request_payload_json 的 referencePackage.shot 提取（无 shot 语境的独立提交为 null，不受限）
```

- 提交前查同镜活跃生成：存在 → 直接返回现有 submission（用户看到「正在生成中」）
- **服务端并发闸门**：per-project 活跃 submission 计数上限（如 image 4 / video 2，按 provider 限额配置），超限返回排队/拒绝——前端 per-client 队列（image 2/video 1）在协作下不再足够

### 4.5 前端

- **localStorage key 加 userId 命名空间**：`zhiying:m1:workflow:v1:{userId}:{projectId}`，迁移时清旧 key（防跨账号串数据）
- 项目入口摸底：若无项目列表页则补最小列表页（「我拥有的」+「参与中的」两栏），被邀请者登录后才有入口
- 成员面板：列表 + 角色改 + 移除 + 邀请（挂项目设置/列表页）
- 画布 viewer 只读：现有 `readonly` 启动参数接通成员角色
- **「他人也在编辑」提示**：编辑期间定时（如 10s）GET workspace revision，发现变化 → 顶栏横幅提示（P0 无 WS，轻量探测兜底体验）
- **协作总开关**挂 `operations_feature_flag`（`collab.enabled`），关 = 回落现状单人路径

## 5. P1：实时画布

### 5.1 通道与协议

Spring 原生 WebSocket（不用 STOMP）：`/ws/v1/projects/{projectId}/canvas`。

握手鉴权：`HandshakeInterceptor` 读 cookie token（与 REST 共用 Sa-Token）+ 查 project_member，写 session attributes，拒绝即关。**一个项目 = 一个 room，服务器权威，MVP 人数上限 10-20**（presence 广播 O(n²)，超限拒绝加入并提示）。

信封（JSON，双向）：

```jsonc
// C→S
{ "type": "op",      "ops": [...], "clientSeq": 12 }
{ "type": "presence","state": { ... }, "tabId": "t_3" }
{ "type": "sync",    "lastSeq": 3401 }
// S→C
{ "type": "snapshot","seq": 3405, "workflow": { ... } }
{ "type": "ops",     "seq": 3406, "actorId": "u7", "ts": 1787..., "ops": [...] }
{ "type": "presence","actorId": "u7", "state": {...} } | { "type": "presence-off", "actorId": "u7" }
{ "type": "ack",     "clientSeq": 12, "seq": 3406 }
{ "type": "rejected","reason": "readonly" }
```

op 信封带服务器 ts（UI 显示「B · 3 分钟前改的」）。

### 5.2 op 设计：字段级 LWW（Figma 语义）+ 正确性约束

```jsonc
{ "op": "node-create", "node": { /* 新建，全量 */ } }
{ "op": "node-delete", "nodeId": "node_x" }
{ "op": "prop-patch",  "nodeId": "node_x", "pointer": "...", "value": 320 }
{ "op": "edge-upsert" | "edge-delete" | "group-upsert" | "worldbook-upsert", ... }
```

**寻址用 id 路径，禁用数组下标**——分镜卡在 script 节点 content 的 `scenes[].shots[]` 里，并发增删下下标会指错对象（A 删 shot 2 后 B 的 `/shots/5/` 打到另一个镜头）。镜级寻址：`/content/scenes/id:sc_8/shots/id:sh_21/visual`（scenes/shots 建模自带 id）。数组末位追加可用 `-`（JSON Pointer 语义）。

**禁 `replace-workspace` 进协作通道**——它是 Agent 大改写/opening 导入用的整文档替换，经 WS 广播会盖掉人类并发编辑。Agent/opening 输出在服务端 diff 后**拆成增量 ops** 再广播（Agent run 期间人还在编辑的场景由此保住）。

**node-create 仅限新建**：已存在节点的修改只允许 prop-patch（旧客户端拿旧态全量 upsert = 隐藏的状态覆盖通道，堵死）。

冲突语义：
- 不同字段并发 → 都成功（A 拖 `/box/pos`、B 改 `/content/.../visual`）
- 同字段并发 → 后到服务器者胜，服务器定序无时间戳
- 客户端乐观应用 + 丢弃与自己**未确认修改冲突**的服务器下发值（防闪烁）
- **focus-hold 豁免**：输入焦点中的字段（防抖 300ms 未发出）不应用远端同字段 patch，失焦或本地 op 发出后追平——否则正在打的字被冲掉（Figma 同款语义）
- **IME**：composition 期间不 dispatch（避免拼音中间态广播）
- 删除引用校验：node-delete 时检查 characterRefs 等引用，悬挂则标记（A 删角色节点，B 的 shot 引用标「引用已失效」）

NodeID：`node_${clientShortId}_${uuid}`（内嵌 clientID，离线创建不撞车）；旧 id 兼容。

**拖动高频通道**：`/box/pos` 单指针，30–60ms 只推最新值（latest-wins）；接收端 CSS linear transition 插值。内容字段 300ms 防抖 patch。

### 5.3 presence（抄 Yjs awareness 语义）

载荷：`{ userId, name, color, cursor: {x,y}, selectedNodeIds: [], camera: {x,y,zoom} }` + `tabId`

- 不持久化；100ms 节流；15s 心跳重播；30s 超时对端移除；断开广播 removal
- color 从 userId 哈希（头像/光标/选区同色）
- camera 进 presence → **follow mode 免费获得**
- **多标签合并**：同 actorId 多 tabId 的 presence 合并显示「名字（2 窗口）」——顺带修掉单人多标签互相覆盖的现有 bug（两条连接同走 WS 后不再是两个 localStorage 写入者）
- 光标渲染 perfect-cursors；远端选区 = 该用户色 outline + 名字标签

### 5.4 服务端与持久化（崩溃一致性硬约束）

```
Room（内存，per projectId；空房 5 分钟驱逐）
  ├─ sessions: Map<sessionId, actor>
  ├─ seq: long（服务器单调递增，权威定序）
  ├─ workflow: WorkflowDocument（内存当前态）
  └─ flush 防抖 2s：document_json + last_applied_seq 一起落库
```

**写顺序约束**：op 先 append 到 op_log 落库、再广播——否则广播了但没落库，重连补发出现黑洞。
**checkpoint**：document_json 冗余 `last_applied_seq`；Room 重建 = document + log 尾部重放。
**op_log 表（V43）**：`workspace_op_log(id, workspace_id, seq, actor_id, ops jsonb, created_at, unique(workspace_id, seq))`；snapshot 后截断保留近 N 条。
**断线重连**：客户端带 lastSeq，从 log 补发缺失区间；超阈值（500 条）回 snapshot。
**入房时序**：snapshot 确认前本地编辑只进 pending 队列，snapshot 后 flush（本地秒开与 WS 的竞态由 `node-create`-only + prop-patch 约束兜住语义）。
**生成回写**：Finalizer 完成时向房间广播 prop-patch（媒体节点产物就绪），单用户场景顺带摆脱 900ms 轮询（保留轮询作回落）。
**多实例**：P1 单实例；扩容时 Redis pub/sub 转发信封（自带 roomId+seq）。
**WS 防护**：单消息大小上限（如 64KiB）、每连接 op 速率限制、信封 schema 校验（信任边界）；反代 idle 超时配置进部署文档（心跳间隔 < 反代 timeout）。

### 5.5 前端状态改造

- **开工前置：写路径摸底**——grep 全量 setWorkflow 直改调用点出清单，按模块分批收敛（工程量拍脑袋会翻车）
- `dispatchOp(op)` = 本地 apply（乐观）+ WS 发送；收到远端 ops 防回声（跳过自己 actorId）
- localStorage 影子保留为 WS 不可用降级路径（回落现有整文档 PUT + revision CAS + 409 UI）
- undo 维持本地快照栈；收到远端更新清栈（UI 弱化多人 undo 预期）
- smart-clip 剪辑台是"一次性本地编辑"：协作下基线变更给提示（「镜头数据已变化，重新进入剪辑台获取最新」），不实时同步

## 6. P2：协作礼仪

按价值排序：

1. **通知中心（最小站内信）**：生成完成/被邀请/被移除/评论——协作的异步感知基础（B 生成的镜头完成，A 不在画布前也要知道）。浏览器 Notification 推送后置
2. **项目活动流**：生成任务列表 + Agent run 的团队可见性（剪映"团队脚本"核心=分工可见）
3. **follow 跟随**：点头像跟随视角；跟随者一动即退出；被跟随者显示「N 人跟随」气泡；跟随链防环
4. **把大家带到我这里**：opt-out 式自动跟随（导演评审分镜杀手级）
5. **节点锁**：普通锁（editors 可解）；protected 锁（owner 才能解）后置
6. **画布评论**：独立 REST + DB（Figma 决策：评论不进画布协议）；锚定 nodeId + 坐标
7. **分享链接**：viewer 链接（登录即看，可 follow 不可改）
8. **版本历史**：op_log 已在，按时间点快照浏览 + 恢复（恢复=以快照为基线发新 op）
9. **所有权转移**：owner 转让 API（离职/交接场景）
10. **合成导出互斥**：项目级锁，防两人同时合成抢资产
11. **媒体节点归属**：显示「谁生成」（actorId 已在 op 里，纯 UI）
12. **「隐藏他人光标」开关**

## 7. 合规备忘（平台化前置）

- **AIGC 内容标识**（国内《人工智能生成合成内容标识办法》已生效）：成片导出管线需带显式/隐式标识（水印或元数据）——剪辑器 mediabunny 导出与后端 ffmpeg 合成两条路都要补。自托管自用阶段可暂缓，对外提供服前必须。
- 生成内容审核通道（生成式 AI 管理办法）——同上排期。

## 8. Migration 清单

| 版本 | 内容 |
|---|---|
| V41 | project_member 表 + v_project_access 视图 |
| V42 | composer_submission.shot_node_id + 活跃唯一部分索引 + 存量回填 |
| V43 | workspace_op_log 表（P1 实施） |

## 9. 测试与验收

- **后端单测**：requireAccess 角色矩阵（viewer/editor/owner × 读/写/管理）；生成去重（并发同镜两请求一个 submission）；并发闸门超限
- **op 纯函数单测**（P1）：criss-cross patch 收敛性、断线重放幂等、id 路径寻址（含越界/不存在 id 拒绝）、node-create-only 约束
- **架构边界测试**：新 case/domain 层遵守现有门禁
- **P0 验收**：两 smoke 账号（第二个要手动 DB 激活——老坑）共见项目；同镜并发生成只扣一份；viewer 写接口 403；同浏览器换账号不串画布
- **P1 验收**：双浏览器同画布——A 拖节点 B 毫秒级看到；A 改分镜 B 同步变；拔网线重连不丢操作；**千节点画布 + 双端持续 op ≥ 30fps**（复用 L0-L2 基线测法）

## 10. 风险与不做清单

**风险：**
- DAO 判定改造面积大——视图 + case 层统一入口压住，逐模块迁移
- 2MiB 文档上限协作下更紧——flush 时检测超限 UI 警告
- WS 长连接 Sa-Token 过期——握手验一次 + 消息级定期复核（踢出消息）
- 写路径收敛工程量未知——摸底先行，按模块分批

**不做（本期明确）：**
- CRDT/OT、字符级文本协同（触发条件：剧本正文多人共写成为硬需求 → 剧本编辑器单独接 Hocuspocus）
- 任意时长离线编辑（重连=快照+重放本地短队列）
- 全局多人 undo、cursor chat、emote、音频/视频通话
- team/org 实体、邮件邀请令牌、团队计费池
- 移动端（用户已定 A 桌面优先）

## 11. 交付顺序（修订版）

```
P0（1 个里程碑）
  1. V41 migration + requireAccess 判定层
  2. DAO 逐模块迁移（Project→Workspace→Composer→Asset）+ 项目列表摸底/最小列表页
  3. V42 生成去重 + 服务端并发闸门
  4. localStorage userId 隔离 + 成员管理 UI + viewer 只读 + 「他人编辑中」提示 + collab feature flag
P1（核心里程碑）
  5. 写路径摸底清单 → WS 端点 + Room + snapshot/ack（单客户端回环自测）
  6. op 通道收敛前端写路径（分批）+ id 路径 prop-patch + node-create-only + Agent/opening 增量化
  7. presence（光标/选区/头像/多标签合并）+ focus-hold + 双开浏览器验收
  8. op_log + checkpoint + 断线重连 + Finalizer 回写画布 + WS 防护
P2（按价值拉）
  9. 通知中心 → 10. 活动流 → 11. follow/带到我这里 → 12. 节点锁 → 13. 评论 → 14. 分享链接/版本历史/所有权转移/合成互斥
```

## 来源

- Figma multiplayer（架构主依据）：figma.com/blog/how-figmas-multiplayer-technology-works
- Excalidraw reconciler：plus.excalidraw.com/blog/building-excalidraw-p2p-collaboration-feature
- tldraw sync / follow / awareness：tldraw.dev/blog/announcing-tldraw-sync · tldraw.dev/sdk-features/user-following · github.com/yjs/y-protocols
- Miro 注意力管理/锁定：help.miro.com
- Yjs 选型：github.com/cat-keeper/yjs4j · github.com/yjs/y-protocols/blob/master/PROTOCOL.md
- 竞品协作格局：LTX/Flow/Runway/即梦/剪映/天工 各官方文档
- zhiying 现状：workflow-types.ts / workspace-ops.ts / ProjectWorkspaceCaseImpl / StudioAgentController / use-shot-queue 等（file:line 见调研报告）
