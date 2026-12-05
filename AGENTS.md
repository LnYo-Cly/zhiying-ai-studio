# 知影 Agent 入口

本文件是本仓 coding agent 的唯一入口；项目生命周期由 HA 管理，长期业务事实在 harness/context/，仓库级契约和规范在 harness/standards/。

docs/project-context/ 已退役，只保留迁移指针；不要再往 docs/project-context 写 roadmap、plan、milestone、task packet 或 decision-log。

## 项目概况

- 项目名：知影（zhiying）
- 定位：中立 AI 影视 / 短剧 / 漫剧创作工作台；资产驱动生成，不自研生成模型。
- 仓库形态：单仓早期项目；当前有 web/ 和后端骨架 backend/。
- 默认分支：master
- 当前推进：G0 非 AI 后端基础阶段（账号、项目、资产沉淀、灰度/监控/应急）。旧 M1 一致性垂直切片已由 `dec_01KYQD7YY0SEBW6BP17KR2WFAM` 退役，不是当前生成链路里程碑；真实推进以 HA task/milestone 投影为准。
- 交付模型：subagent-worker 已启用（`dec_FD913973A25519D3264F9FA177`）；CEO 负责 mission、decision、语义验收与 PR 面，实现与取证派给声明身份。身份真源是实体库，用 `ha agent list` / `ha squad list` 查，不要凭本文件的记忆派活。module-parallel 仍未启用。

## 不可违反的规则

1. 先读 harness/harness.yaml；若已有当前 task，先读该 task 的 task_plan.md / read_set.md，再按本文件矩阵读取最小上下文。
2. HA 是生命周期 SSoT：task / milestone / progress / execution / review / fact / decision 都走 HA；不要在 docs 维护第二套计划。
3. harness/context/ 是长期产品、架构、集成、调研事实；harness/standards/ 是契约和仓库标准；两者不要复制 HA task 进度。
4. 模型中立是底线：不要把核心流程写死到单一模型；v1 只允许为了验证接 Seedance + Kling 两个适配器。
5. 不提交 .env、API Key、Token、私有素材、生成产物或客户数据。
6. 前端改动必须先读 web/AGENTS.md；Next.js 版本较新，必要时查 web/node_modules/next/dist/docs/。
7. 非平凡任务使用 ha task create 创建/推进任务。最新 HA 默认走 local daemon，已初始化项目不要重复 ha init，日常不要设置 HARNESS_DAEMON_MODE=direct；多仓/切仓先用 ha daemon repo register --repo-id <id> --root <path> 明确路由。
8. 改 API / 外部模型接入时，同步更新 harness/standards/contracts/ 与 harness/context/integrations/；承重取舍用 ha decision。
9. 声称完成前至少跑一个相关检查；前端当前最小 gate 是 npm run build --prefix web，后端当前最小 gate 是 mvn test -f backend/pom.xml，治理/文档任务至少跑 `ha doc status --json`；涉及 preset 时另跑对应的 `ha preset check <id>`。命令面以当前 `ha --help` / `ha capabilities` 为准。
10. 分支名使用 feature/YYYY-MM-DD-purpose 或 hotfix/YYYY-MM-DD-purpose，例如 feature/2026-07-12-canvas-alignment、hotfix/2026-07-12-mobile-menu-overlap；purpose 使用简短 ASCII kebab-case。合法前缀以 `scripts/validate-governance.mjs` 为唯一定义处；chore/docs/fix 类改动走 feature/ 分支，类型语义由 PR 标题前缀（feat|fix|docs|chore）承载。
11. 每次执行 PowerShell 命令必须先声明 UTF-8 输出编码：命令前缀统一加 `[Console]::OutputEncoding=[Text.Encoding]::UTF8`（本机控制台 codepage 为 cp936/GB2312，不声明时 ha/git/gh 等子进程的 UTF-8 输出会被按 GBK 显示与转码，中文和 JSON 观察结果全部失真）。含非 ASCII 的入参另优先走 `--from-file` / `--json-input` 文件注入。

### 前端源码规模与模块化硬规则

- `web/components/**` 组件和 `web/**/hooks/**` Hook 的有效代码行数不得超过 300 行。
- `web/app/**` 页面、`web/lib/**` 领域模型/普通业务库不得超过 500 行；测试文件不得超过 800 行。
- 规模检查跳过空行、纯注释行，并排除 `web/public/**`、`.next/**`、覆盖率/生成资产。
- 超过阈值必须拆分为单一职责模块；临时例外只能登记在 `web/source-size-exceptions.json`，并包含路径、阈值、可信理由、责任人、过期日期。
- 新增前端源码文件、组件、Hook 和目录不得使用 `xyq` 前缀或同义旧产品缩写；使用当前领域名称（如 `portal-page`、`showcase-work-feed`、`canvas-workspace`）。历史文档和 legacy 证据可保留原始名称，但不得在新代码或新文档中复制。
- 页面位置不是业务领域：不得把 `home`/`Home` 作为新组件、DTO、用例、领域类型或 API 资源的前缀。根路由 `/` 可以承载入口聚合，但能力应按 `portal`、`showcase`、`workspace`、`studio`、`publication` 等实际职责命名。
- `npm run lint --prefix web` 是前端提交前硬门槛；不得用长期例外替代拆分。

### 前端组件库优先硬规则

- 新写任何前端 UI 前必须先找现成组件：按场景从简单到复杂（布局、表单、按钮，到弹窗、菜单、表格、聊天等元素组件），先查项目内 `web/components/ui/`（shadcn 原语）和项目已封装的可复用组件（如 portal 的 AsyncStateCard、admin 的 ConfirmDialog/DataTable）；项目内没有再按序取件：**shadcn 官方 → AI Elements（elements.ai-sdk.dev，默认优先）→ prompt-kit → 其它维护良好的成熟库**；确认无合适组件才允许手写。AI 场景件（附件、思考流、工具调用、引用等）两库重叠时由开发者按组件判断，默认 AI Elements 优先；均按需单件引入（registry 源码进仓），不整包。
- 相邻能力跟随已装家族：若某能力相邻件已用某库（如 AI Elements），后续相邻件优先留在同库，避免两族间距/圆角/焦点细节露缝；微弱的组件优势不抵家族一致性。
- 不得重复造轮子：仓内已有同能力组件（弹层、焦点管理、骨架、空态、下拉、确认框等）时，必须复用或扩展现有实现，不得另写一份。
- 发现手写实现被组件库或项目组件替代后，应完成迁移并删除旧实现；同一能力只允许一个实现（该约束针对仓内安装面，不限制选型池同时备选多库）。

## Git 分支与 Worktree 纪律

- 主分支（默认分支——`master` 或 `main`，以仓库实际为准）只读：本地永不直接提交。任何改动在分支上完成后经 PR 合入远程主分支，再 `git pull` 同步本地。
- 新开分支或 worktree 前，先把本地主分支更新到远程最新（`git fetch origin` 后 `git pull --ff-only`），保证分支基点不是过期的主分支。
- worktree 只服务于多分支并行推进的场景（例如一条功能分支 + 一条 fix 分支同时开工）；单线任务直接在当前仓库开分支，不建 worktree。
- 一个分支只做一类改动：功能、修复、重构分开开分支，不把不同性质的操作混进同一分支。
- PR 合并后立即清理：删除已合并的远程与本地分支，`git worktree remove` 移除对应 worktree（残留目录用 `git worktree prune` 收尾），不留过期分支和工作树。

## 反过度工程行为规范

目标：让 Agent 默认写最少、最直、删多于加的代码。

### 心智底座与三问

1. 修复的默认动作是删除或收窄，不是新增机制。
2. 举证责任倒置：默认不加任何代码。要加，先举证它保护的假设仍成立；举不出就不加。
3. 警惕加法偏见：人和 AI 天然偏加，主动对抗它。

写新函数/新层/新配置前逐条回答（答不出就停手）：① 这层保护的假设能不能直接修掉？ ② 是在解决根因还是掩盖症状？ ③ 评审会问「为什么不直接删/改源头？」吗——会就照做。

### 兜底代码与硬约束

见到 catch 吞错、「理论上可能 null」的防御、以防万一的重试/降级/缓存、为将来换实现的包装层、feature flag/兼容层——先质疑：它防的失败真的会发生吗？发生了是掩盖根因还是解决根因？能不能直接改根因？答不出「会发生 + 解决根因 + 无法直接修」就删掉。**反水面循环铁律**：A 引出 B，B 引出 C——停，回 A 找最简解。

硬约束：① 过时路径直接删，不加兼容层。② 最简实现，不引入猜测性抽象。③ 新能力落地同时删旧路径，同一能力只允许一个实现。④ ≥2 个真实调用方才抽模块。⑤ 先用已有依赖，没读过库文档不断言它缺能力。

### 边界与纪律

- **防意外，不防误用**：验证输入格式可以；为「调用方可能用错」包一层 wrapper 不可以。
- **严禁无谓的计算与校验（重点）**：**极其反感**动辄计算哈希（Hash）、校验和（Checksum）或进行深度对比。只有当「替代的操作代价极大（例如全量落盘/发网络），且提前计算哈希能显著节省成本，并且结果会改变下一步行为」时才允许加校验/哈希。默认情况：直接传数据，让底层报错。
- **不痴迷不可达角落**：只有受支持的正常用法能到达的路径才算数，不要为理论上存在但实际不可能发生的角落写防御代码。
- **直接判断，不要清单**：需要判断的地方就直接用条件判断（`if/else`），不要自己造一套复杂的检查清单、评分表或重复复核机制。
- **加诊断前先三思**：加诊断（日志 / 断言 / 监控）前先问：它探测哪种失败？真发生了我会做什么不同的事？答不出就不加。
- **改动纪律**：改 bug 先定位根因，不在症状处加层。报告变更说清 +/− 行数；保留旧路径要给理由。diff 越小越好，删除与新增同等计功。

## 任务阅读矩阵

| 任务类型 | 先读文件 |
| --- | --- |
| 当前 HA 任务 | harness/tasks/<task-id>/task_plan.md、read_set.md、progress.md |
| 产品边界 / 该不该做 | harness/context/product/goal-boundary.md |
| 领域模型 / 角色卡 / 场景卡 / 分镜 / 资产 | harness/context/product/domain-model.md |
| 画布 / Agent 工作区 | harness/context/product/canvas-agent-workspace.md、web/AGENTS.md |
| 架构 / 管线 / 适配器 | harness/context/architecture/zhiying-architecture.md |
| API / 数据 / 适配器契约 | harness/standards/contracts/ |
| 当前里程碑 | harness/milestones/g0-backend-foundation.md、harness/milestones/m1-consistency-slice.md + HA task list/tree |
| 决策追溯 | ha decision list/show；历史快照见 harness/context/product/legacy-decision-log.md |
| 竞品 / 模型能力 / 生产耗时证据 | harness/context/research/ |
| 外部集成 / Chatfire / Seedance / Kling / ai4j | harness/context/integrations/zhiying-integrations.md、harness/standards/contracts/ |
| 前端实现 | web/AGENTS.md、web/app/、web/components/、web/lib/ |
| 后端实现 | backend/AGENTS.md、backend/README.md、backend/pom.xml、backend/src/、harness/standards/contracts/ |
| 本地启动 / 构建 | README.md、web/AGENTS.md、backend/README.md |

## 标准执行流程

1. 确认请求归属：当前 milestone、后续 backlog，或新 HA milestone/task。
2. 读取矩阵中最少文件；不要全量加载 harness/、docs/ 或 node_modules/。
3. 找已有组件/工具，优先复用；不要新增依赖，除非现有依赖和平台能力做不到。
4. 实现时保持适配器边界：核心资产模型不认识某家 API 的私有字段。
5. 用 daemon-backed ha task progress append 写入关键进展和验证证据。Windows 本地 CLI 写入前设置 HARNESS_ACTOR=agent:codex、HARNESS_GIT_AUTHOR_NAME=LnYo-Cly、HARNESS_GIT_AUTHOR_EMAIL=lnyocly@gmail.com。当前 CLI 用 `ha task start <task-id> --ttl-ms <ttl>` 获取 execution lease；租约信息只用于本次生命周期命令，禁止写进仓库、文档或日志摘要。
6. 若出现 credential_unknown / journal_unavailable，先查 ha daemon status --json、harness/people.yaml 和 repo registry；只有恢复场景才临时使用 HARNESS_DAEMON_MODE=direct + HARNESS_DIRECT_WRITE_REASON=recovery。
7. 收口时说明：改了哪些文件、验证命令、残余风险。

### 已验证的 HA 任务生命周期（命令面以 `ha <domain> --help` 为准）

1. `ha task create --title "<title>" --preset <preset>`；工作分组（旧里程碑职责）用 `ha work create --title "<name>"` 建 work 根任务，再以 `ha task create --work <id>` 挂载子任务；`--task-class` 仅接受 `standard|work|long_running`。
2. 填满 `task_plan.md` 全部小节（含 `CI/Gate Authority Stop Condition`）→ `ha doc sync --submit --path tasks/<id>-<slug>/task_plan.md`。
3. 派发执行：`ha agent run <agent-id> --task <id>`（`ha runtime run` 只派无绑定 prompt）；无派发记录的执行无法 declare-executor，单人仓评审会卡 `actor_unauthorized`。
4. `ha task start <id>` 取执行租约（Harness 托管 worktree，无需手切）。
5. 提交：`ha task submit <id>`；或 `ha task settle <id>` 一次跑通租约准入→文档同步→提交→证据准备的确定性链。
6. owner 分诊：`ha task adjudicate <id> --forward` 转独立评审（`--return --note` 退回重做）→ 独立评审 `ha task review-execution <id> --review-id <rid> --from-file <review.json>`（JSON：verdict、reason、evidenceChecked）→ owner `ha task review-consent <id> --review-id <rid>` 采纳（冲突评审 `--dispose <id> --rationale`）。
7. `ha fact record` 0..N → 填 `closeout.md` → `ha doc sync --submit` → `ha task complete <id>`。声明了 gate 的任务先留见证：`ci` gate 由 GitHub Actions 观测或 `ha task attest --gate ci --result pass` 人工见证，code-doc gate 用 `ha task code-doc reconcile --path <p>`；无派发记录的已提交执行先 `ha task declare-executor` 修复归属。

### 端到端验收（do-anything / `da` CLI）

- 改动页面、API 或数据库表结构、单元测试无法完整证明端到端链路时，配合 [LnYo-Cly/do-anything](https://github.com/LnYo-Cly/do-anything)（本机已安装 `da` CLI，Windows 默认路径 `%LOCALAPPDATA%\Programs\da\da.exe`）完成浏览器 UI + HTTP + PostgreSQL 一体化真实链路验收，执行细节先读 `do-anything` skill。
- **使用前先检查更新**：每次用 `da` 做验收前，先执行 `da update --check` 检查是否有新 Release；若存在新版本，确认后执行 `da update` 完成校验升级再运行验收（当前 Shell 未继承用户 PATH 时直接调用 `"$env:LOCALAPPDATA\Programs\da\da.exe"`）。
- 验收纪律：已有 YAML 用例先 `da lint` 再 `da run`；新链路先通过 `da session` 探索后 `da session export` 导出可重放 YAML；密码/Token/连接串一律使用 `${env:NAME}` 注入；失败包与 `--record` 证据目录（`.da/`）仅作本地取证，禁止提交入库。

## 本地命令

| 用途 | 命令 |
| --- | --- |
| 前端开发 | npm run dev --prefix web |
| 前端构建 / 当前最小回归 | npm run build --prefix web |
| 后端测试 | mvn test -f backend/pom.xml |
| 端到端验收工具检查更新 | da update --check（有更新时执行 da update） |
| 端到端用例校验 / 回放 | da lint <path>；da run <path> --record <dir> |
| Harness 环境检查 | ha doctor --json |
| Harness daemon 状态 | ha daemon status --json |
| Harness 文档状态 | ha doc status --json |
| Harness 状态 | ha daemon status --json |
| 当前任务列表 | ha task list --json |
| 新建普通任务 | ha task create --title "<title>" --vertical software/coding --preset standard-task |
| 新建文档/设计任务 | ha task create --title "<title>" --vertical software/coding --preset docs-task |
| 新建工作（里程碑接替） | ha work create --title "<title>"；子任务 ha task create --work <work-id> --title "<title>" |

## 外部依赖

| 依赖 | 用途 | 契约文档 |
| --- | --- | --- |
| Chatfire API | OpenAI 兼容中转；M1 用于 Seedance + Kling 视频生成/查询验证 | harness/context/integrations/zhiying-integrations.md |
| ai4j | 用户自有并持续维护的 Java AI SDK；后端优先通过它接入 Chat/Image/RAG/Agent/Video 能力 | harness/context/integrations/zhiying-integrations.md |
| 易支付 / Trovebox Pay | 后续微信/支付宝收款、会员和 credits 充值；密钥只进 .env | harness/legacy/docs/.harness-private/coding-agent-harness/context/integrations/epay-payment-api.md |

## 当前残余

- CI、PR 模板与 `master` 分支保护已配置；当前独立开发阶段审批数为 0，首个第二位审查者加入后再启用至少一名非提交者批准。
- 后端 backend/ 已有服务骨架；G0 正在推进登录注册、真实 PostgreSQL 持久化、项目/资产沉淀、灰度/监控/应急。ai4j provider 调度仍由后续 M1/G2 接入。
- harness/context/product/legacy-decision-log.md 是历史快照；新承重决策必须走 HA decision。

## 范围与判断约束

=== SCOPE LIMITS (these bound what you PROPOSE, never what you look for) ===
Report anything that is actually wrong here — including a rare-looking case, if
this project actually produces it. Then keep the fix in scope:
1. This is not a security paper. Verification is welcome; over-defense is not.
   Unless this project states otherwise, assume a cooperating operator on their
   own machine; if it has a real adversary, it will say so and that scope wins.
2. Do not add hashes, checksums or fingerprints unless the hash replaces a
   materially more expensive operation AND its result changes what happens next.
3. No defensive scaffolding: no feature flags, migration frameworks, compat
   layers or wrappers for cases that do not occur here.
4. No corner-case obsession: exotic encodings, symlink races, RTL text and
   millisecond races are out of scope unless the case is reachable through this
   project's supported use — its documented inputs, its published interface, its
   real data. Reachable is enough; you do not need a reproduction. Constructible
   in principle is not enough.
5. Where judgement is needed, judge. Do not replace it with a scoring table, a
   checklist, or a re-verification loop over something already settled.
6. None of this overrides security, migration, verification or review that the
   user, this project's own conventions, or a higher-priority rule asked for.
   Those were requested; they are the work, not scope creep.
Shapes already seen, for calibration. Examples, not a checklist — a real finding
is not dismissed by resembling one:
  H  hashing every row of two spreadsheets to answer what comparing cells answers
  H  writing checksum files that nothing ever reads
  E  hardening the accounts of an app that has no users and no deployment
  R  auditing your own patch all night while the feature stays unwritten
  R  a reviewer that returns a failing verdict on everything
  O  guards whose justification is the previous guard, not the requirement
And two that look like the above and are not. Report these:
  ✓  a digest that lets you skip re-reading a large file you already have
  ✓  a rare-looking input this project's own documentation example produces

Before running any check, answer: what specific failure would this detect, and
what would I do differently if it occurred? No answer means do not run it.
Say plainly when something is correct. Do not manufacture findings.
