# LibTV 画布深度对齐 — Gap 总表（2026-08-18 分析）

> 来源：9 路并行 subagent（inventory×2 + 维度 gap×6 + 合成×1）+ 本机 Chrome 目视实测  
> 工作流：`wf_db575678-e0b` · 落盘：`docs/research/libtv-canvas-gap-2026-08-18.md`  
> 基线分支观察：`fix/2026-08-18-catalog-modal-portal`（master 已含 PR #16–#19）

## 0. 一句话诊断

**主路径断 + 骨架成色不够，双重问题。**  
壳（三栏/Composer 几何/多选包络/跟随 pill/文本生成）已像产品；但 **媒体生成是全假入口**（BE 硬拒 + 唯一 poller 随 Composer 卸载）、**媒体卡仍是 ~176 玩具尺寸**、**签名 URL 5 分钟失效后预览全挂**、大量可点按钮只 toast「即将接入」。在「合格 AI 创作无限画布」标准下，当前更像可演示的工作流壳，而不是可创作的媒体画布。

### 0.1 本机实测（2026-08-18 · `localhost:3000/canvas`）

| 观测 | 数据 |
|---|---|
| 媒体节点屏幕尺寸（73% zoom） | image ≈ **129×147**，video ≈ **154×147**（LibTV 空态基准 **350×350**） |
| 选中视频节点 | 侧 ⊕ 出现、类型色 ring；Composer 挂载 660×244 |
| Composer 可见性 | viewport 682px 高时 Composer top≈649，**仅露出 ~33px**，210px 被底栏/折线下裁切 — **无 auto-pan** |
| 已上传媒体 | 图/视/音多节点显示「**预览失效，请重新上传**」——吻合 signed URL TTL / 无 rehydrate |
| 空视频 try | 「首尾帧 / 首帧 / 上传」可见，但点选不扩卡 |

---

## 1. P0 阻断（不做就不算 AI 创作无限画布）

| id | gap | why P0 | effort | backend? | primary files |
|---|---|---|---|---|---|
| **GEN-01** | **生成生命周期断裂**：queued 后关 Composer → 唯一 `useComposerGeneration` poller 卸载；进度冻结；取消/重试仅 `stopPropagation` | 文本路径也不可靠；专业用户一发就卡「生成中」；合并 NC-04 / IF-01 / IF-03 | M | **是**（cancel/retry API + 独立 poller） | `use-composer-generation.ts`, `use-canvas-node-actions.ts`, `canvas-stage.tsx`, `workflow-node-card.tsx`, `node-local-composer-types.ts` |
| **GEN-02** | **媒体 Composer 全假**：UI 完整图/视/音 + Send，BE `media_submission_not_supported` / 422；即便放行也 **无 assetIds 落点** | 最高优先级「说谎控件」；用户配参后才死。合并 CMP-P0-media-submit + media-gen-no-assetids | L | **是** | `ComposerGenerationCaseImpl.java`, `node-local-composer.tsx`, `canvas-node-media-actions.ts` |
| **MED-01** | **deliveryUrl 签名 TTL≈300s，工作区加载从不按 assetId 重签**；blob 失败路径也会被持久化 | 刷新/等几分钟 → 全画布「预览失效」；本机已复现 | M | 半（FE rehydrate + 可选 BE 批量签） | `AssetCaseImpl.java`, `canvas-media-persist.ts`, `use-workspace-persistence.ts` |
| **NC-01** | **媒体节点尺寸体系未对齐 350 基准**（空 350²；选中+Composer 622×350；有内容视频 9:16≈350×622） | 首屏「玩具卡」是不像 LibTV 的第一观感根因；实测 ~154×147 | M | 否 | `workflow-templates.ts`, `workflow-node-factory.ts`, `workflow-node-card.tsx` |
| **NC-02** | **空媒体 try 列表 + 选中扩卡行为错**（文案/样式/不扩 622） | 空节点无「点一下开干」专业入口；依赖 NC-01 的 box 状态机 | M | 否 | `workflow-templates.ts`, `workflow-node-preview.tsx`, `use-canvas-node-actions.ts` |
| **CMP-00** | **Composer 锚在节点下 8px，无 ensure-in-view / auto-pan**；节点偏下时 660 面板大半出屏 | 实测仅 33px 可见 — 生成主 UI 不可用；LibTV 会保证 Composer 进视口 | S | 否 | `canvas-stage.tsx` `ComposerAnchor`, `use-canvas-viewport.ts` |
| **CMP-01** | **素材库点选 noop + 角色库 pill 挂羊头**（`assetId` 忽略；character-lib 打开通用节点 dump） | 参考链路表面活着、点了无引用 | M | 半 | `composer-asset-picker.tsx`, `node-local-composer.tsx`, `composer-quick-pills.tsx` |
| **CMP-02** | **Style `modelConstraints` 只锁 UI 不切 model** | 媒体一通就会 silent 错模烧积分 | S | 否 | `node-local-composer.tsx`, `creative-catalog-api.ts` |
| **SEL-01** | **创建副本丢 content + 多选 forEach 丢节点** | 复制出空壳、多选可能只剩 1 个 | S | 否 | `use-canvas-node-mutations.ts`, `workflow-node-factory.ts` |
| **WC-01** | **移动端左右栏抽屉未接线**（state 有、UI 无） | 窄屏核心创作链路断 | M | 否 | `workspace-shell.tsx`, `use-canvas-workspace-state.ts` |
| **IF-02** | **外置标题反缩放缺宽度补偿** | 任意缩放标题几何错；误点邻卡 | S | 否 | `workflow-node-card.tsx`, `workflow-node-card-header.tsx` |

---

## 2. P1 成色差距（专业用户 5 分钟内会骂）

| id | gap | why P1 | effort | backend? | primary files |
|---|---|---|---|---|---|
| **CMP-03** | 报价/余额/warnings UX 死：底栏静态 catalog 积分；无预提交 quote；服务端警告不渲染 | 付费感假；媒体通后必炸 | M | 否（BE quote 已有） | `use-composer-generation.ts`, bottom-bar, `node-local-composer.tsx` |
| **CMP-04** | 首帧/首尾帧 gen-type 仅 ordinal remap；无槽位徽章/最小引用校验/按能力自动切类型 | 模式看起来真、图形状可错提 | M | 半 | `node-local-composer-types.ts`, `composer-reference-utils.ts`, `composer-reference-cards.tsx`, `ComposerModelPolicy.java` |
| **CMP-05** | 标记模式 = 48px 缩略图拖框 + prompt 坐标文本；关 pill 丢 marks；无区域 banner/真 mask | 像 inpaint 实为装饰 | M | **是**（真区域语义时） | `composer-reference-cards.tsx`, `ComposerReferenceSupport.java` |
| **CMP-06** | @ 提及只能列已引用卡；Reference OFF 弱；无 auto gen-type | 双通道引用半接线 | M | 否 | `composer-text-input.tsx`, `node-local-composer.tsx`, `canvas-stage.tsx` |
| **NC-05** | 多图无折叠「N张」badge / 展开 2×2 / 设主图 | 批量出图不可管理 | M | 否 | `workflow-node-media-preview.tsx` |
| **NC-07+09** | 有内容标题无分辨率 meta；媒体空壳/try token 旧（#202225 vs #262626） | 信息密度与文本卡不属同一设计系统 | S | 否 | card/header/preview, `canvas-types.ts` |
| **NC-08** | 文本 try 预设不建「预设-」组 + 样例 + 连线 | 空画布尝试搭不起可跑小工作流 | M | 否 | `use-canvas-node-actions.ts` |
| **SEL-02** | 无画布剪贴板 Ctrl+C/V/X + 空白粘贴菜单 | 偏离 Figma/流程画布肌肉记忆 | M | 否 | `use-canvas-keyboard.ts`, `canvas-context-menu-items.ts` |
| **SEL-03** | 缺 Ctrl/Cmd 点选加减选（仅 Shift 框选 additive） | 无法逐个编辑选区 | S | 否 | `use-canvas-selection.ts`, `use-canvas-interactions.ts` |
| **SEL-04** | 打组仅创建+底板：无解散/重命名/折叠；删节点留死组 | 打组不可逆 + 脏数据 | M | 否 | `use-canvas-node-mutations.ts`, `multi-select-layer.tsx`, `workflow-graph.ts` |
| **SEL-05** | 空画布 4 预设卡缺失（G8） | 新用户无一键起手 | M | 半（模板/模型数据） | `canvas-workspace-view.tsx` |
| **WC-02** | 左栏资产只渲 `referenceImages`；角色/场景等未铺 | 资产驱动创作入口弱 | M | 否（API 已装配） | `workflow-sidebar.tsx`, `library-asset-api.ts`, `asset-model.ts` |
| **WC-03** | 跟随仅 pan 居中，无 √2 fit；缩放手势与产品契约不一致（裸滚轮平移 vs 文档「滚轮缩放」；无 pinch） | 跟随发飘；桌面/触控预期错。合并 follow 两处报告 | M | 否 | `use-workspace-actions.ts`, `use-canvas-navigation.ts`, `use-canvas-viewport.ts`, toolbar 文案 |
| **IF-04** | 多拖/resize 每帧 `setWorkflow` 全图；无 memo/culling；连线 preview 不节流 | 稍大图就卡 | M | 否 | `use-canvas-gestures.ts`, `use-canvas-connections.ts`, stage |
| **IF-05+06** | 组标题不反缩放且不可编辑；端口 80 hit 常驻吞边沿框选/平移 | 组半成品；密布局手势坏 | S | 否 | `multi-select-layer.tsx`, `workflow-port-button.tsx` |
| **IF-07+08** | 边无重连/类型菜单；Esc 不分层（应先关 Composer 再清选区） | 修线难；快捷键肌肉记忆被毁 | M / S | 否 | connections, edge-layer, `use-canvas-keyboard.ts` |
| **IF-12** | 生成 poller/取消、选区/Esc、标题反缩放、连线阈值 **缺回归测** | GEN-01 类 bug 无护栏 | M | 否 | 对应 hooks + card tests |

---

## 3. P2 打磨

| id | gap | why P2 | effort | backend? | primary files |
|---|---|---|---|---|---|
| **NC-10** | 视频原生 `controls` vs 画布内播放条 | 像网页嵌入 | M | 否 | `workflow-node-media-preview.tsx` |
| **NC-11** | smart-clip / frame-analysis / shot 空壳无 try | 菜单半成品 kind | L | **是** | templates, preview, panels |
| **NC-03/IF-10** | 媒体内容顶栏剪辑/高清/变体等多为 banner 桩 | **宁藏勿假**；真能力再露出 | L | **是** | `workflow-node-card-header.tsx` |
| **CMP-07** | 高级设置非 fold；图多出 autoValidate；无 web-search（可有意不做） | 肌肉记忆偏 | S | 否 | `node-local-composer-popups.tsx` |
| **CMP-08** | 缺图片 conditional「预设」pill；placeholder/expand z-token 漂移；ref 无 slot 角色徽章；busy 锁部分 | 非阻断 polish | S–M | 半（预设库） | pills, shell, expanded-overlay, reference-cards |
| **SEL-06** | 快捷键远少于 LibTV；空白右键项不对齐；多选栏顺序；跟随/排列深度 | 效率与肌肉记忆 | S–M | 否 | keyboard, context-menu, multi-select-layer |
| **SEL-07** | 「合并分镜组」语义未定 | 产品决策前置，勿先做 | L | 半 | multi-select-layer |
| **WC-04** | 双击策略 foundation vs LibTV 文本例外；顶栏故事板 vs foundation「不做」 | **规范漂移，先决策后改代码** | S | 否 | header, storyboard-view, foundation md |
| **WC-05** | 缩放预设档少；工具箱/教程占位；资产缩略弱 | 信任与便利 | S–M | 否 | toolbar, sidebar |
| **IF-09+11+13** | z-index 无统一刻度；Stage/Composer/Card 顶 300 行；浮层 a11y 不全 | 迭代税与偶发死点 | S–M | 否 | 各 portal/stage |
| **NC-06** | 生成中无模糊中间帧 | 需 provider 中间态；poller 修好后增强 | M | **是** | media-preview, generation |
| **NC-12** | 端口回弹缺 overshoot easing | 纯手感 | S | 否 | `workflow-port-button.tsx` |

---

## 4. 已具备（别再重做）

- **自研无限画布架构**（绝对定位 + SVG 边 + 端口 hit；不用 RF/xyflow）— 勿推倒换库  
- **三栏 WorkspaceShell**（桌面拖宽持久化、顶栏浮岛、底栏缩放/小地图/undo）  
- **Composer 壳 DNA**：~660 宽、149.6/192 高、反缩放锚、pill token、expanded/catalog **portal body**、公共 `composer-shell`  
- **文本生成主链**（quote → submit → poll → 写回；busy 时藏 Composer 的意图在，但 poller 宿主错误——修宿主，别重做协议 UI）  
- **多选三件套**：包络 / 操作栏 / 打组底板渲染；保存资产、批量下载 **真 API**  
- **Agent 跟随骨架**：FollowPill、ESC、mention 预填、添加到 Chat  
- **端口 80/20、合法高亮、拖线、空白 quick-add、边语义色、选中删边**  
- **文本节点**：350 基准、外置标题反缩放意图、try、resize、内联 TipTap  
- **参考 ON 画布点选 + 简单 banner + 引用卡序号结构**；autoValidate/AutoLink **后端已honor**  
- **创作目录 modal** 壳（portal/tabs/fav）— 差数据与选中写 draft，不差第二套 modal  
- **有意产品差异**：薄荷绿品牌、类型彩色 ring、不自动 Inspector、不做第二套大聊天卡覆盖画布  
- **持久化**：local 快照 + 远端 revision；媒体上传落节点  

---

## 5. 建议的下一冲刺切片（2 周 · 最小成色跃迁）

### 目标
两周后：媒体卡「看起来像创作节点」+ 生成「发得出、看得到进度、取消/失败可恢复」+ 不再有最高频说谎控件。  
**不追求**剪辑工具条全真、分镜组合并、全快捷键矩阵。

### 有序工作项（依赖顺序）

1. **GEN-01 生成宿主上提**  
   - poller / submission 状态迁出 Composer（workspace/runtime 级）  
   - generating 不依赖 Composer 挂载  
   - Cancel/Retry 接线（或诚实隐藏直到 API 就绪）  
   - 护栏测试：unmount Composer 后 progress 仍更新  

2. **MED-01 媒体 URL 耐久** + **CMP-00 Composer ensure-in-view**  
   - 加载工作区按 `assetId` 批量重签 deliveryUrl；禁持久化 `blob:`  
   - 打开 Composer 时 auto-pan，保证 660 面板进视口（本机实测仅露 33px）  

3. **SEL-01 副本 content + 函数式多选 duplicate**（半天级，止血）  

4. **IF-02 标题宽度补偿** + **NC-01/02 媒体 box 状态机**（空 350 → 选中+Composer 622×350 → 内容 AR）+ try token  
   - 同一 PR 内完成「卡看起来专业」  

5. **CMP-02 style 锁模真切换** + **CMP-01 资产/角色库点选真引用**（先通 `assetId` 与 characters；名实不符就改文案）  

6. **GEN-02 媒体 submit 最小真路径**（选 1 模态：图 **或** 视）  
   - 通：create → poll → **assetIds** → hydrate → 节点升格有内容尺寸  
   - 未接线模态：**禁用 Send + 明示**，禁止全 UI 假活  
   - 同步 **CMP-03** 最小 quote/余额/错误展示  

7. **WC-02 左栏资产完整列表+缩略** 与 **CMP-01** 共用数据面  

8. **SEL-03 Ctrl 点选** + **IF-08 Esc 分层** + **IF-06 端口 hit 仅 hover/selected** + **IF-12 关键路径测**  

### 本轮明确不做
- 媒体顶栏剪辑/高清/去字幕等（**隐藏桩按钮**，记 NC-03 债）  
- 合并分镜组、完整故事板产品化、shot/smart-clip 深面板  
- 图片预设库、web-search 开关、原生播放条替换、端口 overshoot  
- 全量 LibTV 快捷键 / 空画布 4 卡（可进下一切片）  
- Stage 大拆文件（除非本轮改文件撞 300 行硬顶）  
- 移动抽屉（WC-01）— 若本周无移动验收可顺延，但 **勿宣称移动可用**  

### 验收（必须浏览器目视 + 真路径，不只单测）
- [ ] 空图画布：加 image/video → 卡宽≈350；选中出现 Composer 后扩到≈622×350；try 文案接近 LibTV  
- [ ] 文本：发送 → 关 Composer → pill 进度仍走 → 成功写回 / 失败可重试或可取消  
- [ ] 媒体（本轮接通的模态）：Send 不 422；进度不冻；结果进节点并改尺寸  
- [ ] 未接通模态：Send 不可点或明确不可用，无「配完才报错」  
- [ ] 素材库/角色：点选产生引用卡或边；角色入口名实相符  
- [ ] 复制有内容节点 → 副本仍有 content；多选复制数量正确  
- [ ] 缩放 50%–800% 标题不裁切、不严重压邻卡  
- [ ] Ctrl 点选加减；Esc：先关 Composer，再清多选  
- [ ] 回归：框选/打组/跟随 pill/文本反缩放 Composer 仍可用（R4 已宣称面）  

---

## 6. 与历史文档漂移

| 宣称来源 | 声称 | 代码/证据实际 |
|---|---|---|
| Memory R4 / alignment「收尾=PR+browser QA」 | 参考/标记/目录/高级设置/导出已完成 | **壳与部分 BE 真**；资产库点选 noop、角色库假、quote UX 死、媒体 submit 假、生成 poller 断 — **不能标画布生成 done** |
| BEHAVIORS「已对齐」故事板/智能剪辑/逐帧 | 类型与菜单在 | 深面板 placeholder；**foundation 写明不做独立故事板**，顶栏仍有「故事板」 |
| Inventory A 导航「滚轮以光标缩放」 | 已具备 | 实现是 **裸滚轮平移 + Ctrl 缩放**；与 product 正文及 inventory 自述冲突 |
| Inventory A 选择「Ctrl 加选」 | 已具备 | **selectNode 总是单替换**；仅 Shift 框选 additive |
| PR #17 浏览器验收 Composer/生成相关 | 当轮几何与 disabled 发送 | **未覆盖** poller 存活、媒体 submit、取消重试 |
| alignment 后置 G8/合并分镜/预设/联网 | 明确债务 | 仍 open — OK；勿在 demo 话术里当已有 |
| deep-research / R 线「资产库真 API」 | blocker 已解 | **API 装配 ≠ 左栏/Composer 用满**（仍偏 referenceImages） |
| §1–8 截图基线部分 token | 旧值 | 以 §11 live 与 BEHAVIORS 有意差异为准；勿按旧 `#0a0b0c`/无 try 区返工 |

---

## 7. 风险

1. **假 affordance 信任崩盘**  
   媒体 Send、角色库、内容顶栏、取消/重试、工具箱/教程 — 可发现的死按钮比缺失更糟。策略：**通一条藏其余**。

2. **Portal / transform 陷阱**  
   Composer/catalog/expand 已 portal 避缩放；标题/组标题/多选栏反缩放易再引入「只 scale 不补宽」。任何新浮动 UI 必须：body portal **或** 统一 anti-zoom + 宽度补偿；z-index 拉一张共享表（follow 305 / chrome / modal 600+）。

3. **Fullstack 空洞**  
   前端媒体 Composer 超前 BE；Kling 等适配器薄弱。只做 UI 扩卡会放大「能点不能生」。GEN-02 必须 BE+FE 同切片；Admin 模型路由/积分与画布 quote UX 同源。

4. **生成状态机宿主错误（GEN-01）**  
   继续把 poller 放在可卸载 Composer 内 = 必现冻进度。这是架构级，不是 button onClick。

5. **规范三方互殴**  
   foundation（双击→Agent、无故事板）vs 代码（文本内联、有故事板）vs LibTV 像素。不先写一页「知影有意差异」验收必撕。

6. **性能债务在多选拖/连线 preview**  
   媒体节点变 622 后单帧更重；IF-04 不还，成色 PR 会被「卡」盖过。

7. **300 行硬顶**  
   card/composer/stage/view 已贴顶；P0 改动易逼拆文件 — 预留拆分，避免 exception 膨胀。

---

**Dedup 说明（给排期）**  
- NC-04 ≡ IF-03 ⊂ **GEN-01**  
- IF-01 ⊂ **GEN-01**  
- NC-03 ≡ IF-10 → P2 藏桩  
- sel-follow-zoom ≡ wc-follow-fit → **WC-03**  
- CMP media-submit = **GEN-02**  
- 角色库 + asset noop → **CMP-01**  

**路径索引（实现入口）**  
`G:\My_Project\python\gitlab\产品\zhiying\web\components\create\canvas\` · `...\web\components\canvas\` · `...\web\components\create\hooks\` · `...\backend\zhiying-backend-case\...\composer\`