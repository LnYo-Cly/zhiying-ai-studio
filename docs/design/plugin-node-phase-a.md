# Y11e-A K14 插件节点阶段 A 设计

> 状态：设计草案，待人工评审后拆实现任务。
>
> 代码基线：`842c5e8a`（master）。
>
> 范围：只设计「声明式插件节点」，阶段 A 不执行任何第三方 JavaScript。
>
> 非目标：插件市场、包上传/签名、版本回滚、用户侧安装、插件自定义 UI（阶段 B/C）。

## 0. 结论摘要

1. 前端只新增一个节点 kind：`plugin`。它本身没有端口、参数或执行语义；全部由节点上记录的 `pluginId@version` 对应 manifest 派生。
2. manifest 是管理员安装的 JSON，声明输入/输出资源、有限参数控件、HTTP 提交/轮询、结果取值和每次固定点数。阶段 A 不允许 manifest 携带脚本、任意 HTML 或任意请求头。
3. 前端能力注册表从「按 kind 查静态表」改为「按 node 查：静态 kind 查表，plugin 查已启用 manifest」。manifest 缺失、停用、卸载或版本不兼容时，`nodeCapability(node)` 返回 `null`，节点复用现有「已停用」卡：可见、可拖、可删、无端口、不可执行，数据不丢。
4. 后端继续把 Composer 提交作为节点任务的唯一入口，复用提交 Case、冻结/结算/退款、终态 CAS 和资产登记；插件上游的长轮询新增一张 `plugin_node_task` 表和一个独立 worker，不把插件塞进只服务视频的 `generation_task`。
5. 凭据只在服务端加密存储。现有 `ProviderSecretCipher` / `ProviderSecretCipherAdapter` 就是 Y5（MCP 凭据）应复用的同一套 AES-GCM 端口和实现，不另写加密工具。
6. 出站请求统一经 `PluginEgressGuard` + `SafeEgressClient`：管理员维护精确主机允许列表，拒绝内网/回环/链路本地/元数据地址，DNS 解析后固定 IP，禁重定向，限制响应大小、超时、方法和请求头。
7. 安装/启用/停用/卸载与允许列表变更仅 `admin` 可写；`staff` 只读。审计记录配置变更和任务终态，不记录每次轮询，不记录参数值、提示词、凭据或带查询串的 URL。
8. Agent 只通过一个 kind `plugin` 建节点；已启用 manifest 以目录条目暴露，执行走新的 `request_plugin_execution` 审批工具，审批通过才创建任务并冻结积分。

## 1. 目标、边界与术语

### 1.1 阶段 A 必须做到

- 管理员安装一个 manifest 后，画布菜单出现对应插件节点；不同 manifest 不新增 kind。
- 节点端口、可连性、参数表单、提交请求、轮询和结果落资产全部由 manifest 派生。
- RunningHub / ComfyUI 类外部工作流可以用同一份 manifest 结构接入，不需要为每个工作流写前端代码。
- 上游异步任务失败可重试；用户取消或终态失败时按现有积分语义退款。
- 插件停用、卸载、版本不兼容时，旧节点不丢数据、不崩溃、不可执行。
- 凭据不进入画布 JSON、日志、URL；所有出站请求受 SSRF 防护约束。

### 1.2 阶段 A 明确不做

- 不执行插件提供的 JS、WASM、HTML 或自定义 React 组件。
- 不开放插件读画布其它节点、读任意项目资产、访问任意网络。
- 不做插件包上传、签名、市场、组织私有源、用户侧安装（阶段 C）。
- 不做按上游用量计费；阶段 A 只做每次固定点数。
- 不把插件输出扩展成多输出或 `timeline`；阶段 A 只允许单输出，资源限 `text|image|video|audio`。

### 1.3 术语

| 术语 | 含义 |
| --- | --- |
| manifest | 管理员安装的声明式 JSON，描述一个插件的一个不可变版本。 |
| plugin definition | 一个插件的身份（`pluginId`）和显示信息。 |
| plugin version | 某个 `pluginId` 下的一个不可变 `version`；节点固定引用它。 |
| 插件节点 | 画布上 `kind: "plugin"` 的节点，数据里记录 `pluginId`、`version`、参数值和输入边。 |
| 退役卡 | 现有「已停用节点」兜底卡；plugin 动态退役复用同一视觉与交互边界。 |
| 上游任务 | 插件 HTTP 端点返回的异步任务；由 `plugin_node_task` 持久化。 |

## 2. Manifest 结构

### 2.1 顶层字段

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `apiVersion` | string | 是 | 固定 `zhiying.plugin/v1`；主版本不匹配直接拒绝安装。 |
| `id` | string | 是 | 插件身份，`^[a-z][a-z0-9-]{2,63}$`；安装后不可改。 |
| `version` | string | 是 | 语义化版本，`MAJOR.MINOR.PATCH`；同 id + version 不可变。 |
| `name` | string | 是 | 1–60 字符，画布与菜单显示名。 |
| `description` | string | 否 | 0–500 字符，只作文本展示，不渲染 HTML。 |
| `icon` | string | 是 | 固定枚举：`workflow`、`image`、`video`、`audio`、`sparkles`、`box`；不接受 URL。 |
| `minHostVersion` | string | 是 | 最低宿主版本，语义化版本；高于当前宿主则安装拒绝、已装节点退役。 |
| `permissions` | string[] | 是 | 阶段 A 只允许 `network`，有 `asset-ref` 参数时另需 `asset:read`；出现其它值拒绝。 |
| `credential` | object | 否 | 凭据绑定描述；无凭据插件可省略。 |
| `inputs` | object[] | 是 | 输入槽声明；0–8 个。 |
| `output` | object | 是 | 单输出声明。 |
| `parameters` | object[] | 是 | 参数表单声明；0–32 个。 |
| `execution` | object | 是 | HTTP 执行绑定。 |
| `billing` | object | 是 | 阶段 A 只允许 `{ "mode": "fixed", "credits": <int> }`。 |

manifest 总大小上限 64 KiB；超过拒绝。所有字符串按 UTF-8 计，禁止控制字符（`\u0000`–`\u001f`，换行除外）。

### 2.2 输入与输出

```json
"inputs": [
  { "key": "prompt", "label": "提示词", "resource": "text", "required": true },
  { "key": "reference", "label": "参考图", "resource": "image", "required": false }
],
"output": { "key": "result", "label": "结果", "resource": "video" }
```

规则：

- `resource` 映射到现有 `NodeResourceKind`，阶段 A 只接受 `text|image|video|audio`；`timeline` 拒绝。见 `web/lib/zhiying/node-capability-registry.ts:26`。
- `inputs` 的 `key` 在 manifest 内唯一；`output.key` 固定为 `"result"`。
- 画布当前只有**一个输入端口、一个输出端口**（`WorkflowPortRef` 只有 `nodeId` 与 `side`，见 `web/lib/zhiying/workflow-types.ts:87`）。因此阶段 A 不新增命名端口：
  - 输入端口是否显示 = `inputs.length > 0`；
  - `maxInputs = inputs.length`；
  - 多条入边按 `referenceOrdinal` / 入边创建顺序依次填 `inputs[0..n-1]`；
  - 输入类型合法性 = 源节点 `produces` 属于所有 `inputs[].resource` 的并集；
  - 单个输入槽的精确类型由提交时后端按顺序复核，前端只做并集级拒绝。
- `output` 必须且只能有一个；插件节点只有一个输出端口。

### 2.3 参数控件

阶段 A 只允许以下五类控件。所有控件都是白名单渲染，manifest 不能提供 CSS、HTML、脚本或任意属性。

| `type` | 额外字段 | 说明 |
| --- | --- | --- |
| `text` | `maxLength`（1–8000）、`multiline`（bool） | 单行/多行文本；`multiline` 只切换 textarea。 |
| `number` | `min`、`max`、`step` | 有限数值；默认值必须在区间内。 |
| `select` | `options: [{value,label}]`（2–50 项） | 枚举值；value 1–64 字符，label 1–80 字符。 |
| `boolean` | 无 | 开关。 |
| `asset-ref` | `resource`（`image|video|audio`） | 选择项目资产，提交时只传 `assetId`；服务端解析交付地址。 |

共同字段：`key`（唯一）、`label`、`required`、`default`、`help`（0–200 字符）。不允许 `secret`、`password`、`headers`、`url` 等控件；凭据永远走 `credential` 绑定，不进参数表单。`ComposerDraftMapper` 已有私有字段拒绝逻辑（`apiKey`、`authorization`、`headers` 等），见 `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerDraftMapper.java:139`。

### 2.4 执行绑定

```json
"execution": {
  "mode": "poll",
  "baseUrl": "https://api.example-workflow.test",
  "submit": {
    "method": "POST",
    "path": "/v1/workflows/{{parameters.workflowId}}/run",
    "headers": { "Content-Type": "application/json", "Accept": "application/json" },
    "json": {
      "prompt": "{{inputs.prompt.text}}",
      "imageUrl": "{{inputs.reference.url}}",
      "resolution": "{{parameters.resolution}}"
    }
  },
  "poll": {
    "method": "GET",
    "path": "/v1/tasks/{{submit.taskId}}",
    "intervalSeconds": 3,
    "timeoutSeconds": 600,
    "statusPath": "/status",
    "successValues": ["SUCCESS"],
    "failureValues": ["FAILED", "CANCELLED"],
    "resultPath": "/output/videoUrl"
  },
  "response": { "taskIdPath": "/taskId" },
  "resultHosts": ["cdn.example-workflow.test"],
  "limits": { "maxResponseBytes": 1048576, "requestTimeoutMs": 30000 }
}
```

规则：

- `mode` 只允许 `sync|poll`。`sync` 直接用提交响应取结果；`poll` 先用 `response.taskIdPath` 取上游任务号，再按 `poll` 轮询。
- `baseUrl` 必须是 `https`（管理员显式允许某主机 `http` 时才可为 `http`），不得含 userinfo、query、fragment、IP 字面量；host 必须命中管理员允许列表。
- `submit.path` / `poll.path` 只能是相对路径（以 `/` 开头），不得是绝对 URL、`//host`、`..` 路径；运行时拼到 `baseUrl` 后再次校验。
- `method` 只允许 `GET|POST`；`headers` 只允许 `Content-Type`、`Accept` 和 `credential.header` 指定的一个头；禁止 `Host`、`Cookie`、`Proxy-*`、`X-Forwarded-*`。
- `json` 是受限模板：叶子值只能是字面量或 `{{...}}` 插值。插值来源只有：
  - `parameters.<key>`；
  - `inputs.<key>.text`、`inputs.<key>.url`、`inputs.<key>.assetId`；
  - `submit.taskId`（仅 poll.path/poll 请求可用）。
  未知 token、函数调用、表达式、字符串拼接一律校验失败。
- `response.taskIdPath`、`poll.statusPath`、`poll.resultPath` 使用 JSON Pointer（RFC 6901），只读不写；路径不存在按失败处理，不把上游原始响应写入日志。
- `resultHosts` 是结果下载主机白名单请求；安装时每一项都必须已在管理员允许列表中，执行时再次校验。缺省只允许 `baseUrl` 的 host。
- 时间/大小上限：`intervalSeconds` 2–60，`timeoutSeconds` 30–1800，`requestTimeoutMs` 1000–60000，`maxResponseBytes` 1024–104857600；超出拒绝。平台可再下发更小上限。
- 凭据不参与模板。需要认证时由服务端在请求头注入，manifest 只写 `credential` 描述。

### 2.5 校验规则汇总

安装时按顺序校验，任一失败即拒绝并返回具体字段：

1. JSON 可解析、无重复 key、大小 ≤ 64 KiB。
2. `apiVersion` 主版本等于 `zhiying.plugin/v1`。
3. `id`、`version`、`name`、`icon`、`minHostVersion` 格式合法。
4. `permissions` ⊆ `{network, asset:read}`；`asset-ref` 参数要求 `asset:read`。
5. `inputs` 数量/唯一性/资源类型；`output` 单输出且资源类型合法。
6. `parameters` 数量/唯一性/控件白名单/默认值范围。
7. `execution.baseUrl` 通过允许列表、协议、userinfo、IP 字面量检查；`resultHosts` ⊆ 允许列表。
8. 模板插值只引用已声明字段；路径是相对路径；method/headers 在允许集内。
9. `billing.mode === "fixed"` 且 `credits` 为 0–100000 的整数。
10. 同 `id + version` 已存在时，manifest 必须与已安装内容完全一致；不一致返回冲突，要求升版本。直接比较 JSON 内容，不引入摘要。

### 2.6 版本兼容规则

- 宿主只实现 `zhiying.plugin/v1`。未来 `v2` 需要新宿主分支；`v1` 宿主拒绝 `v2` manifest。
- `minHostVersion` 大于当前宿主版本：安装拒绝；已安装节点按退役卡显示，提示「需要更新知影」。
- 节点固定保存 `pluginId` 与 `version`，不自动漂移到最新版。管理员启用新版本不会改变旧节点；旧节点仍解析旧版本。
- 版本状态：`installed`（已安装未启用）、`enabled`（可新建/可执行）、`disabled`（已有节点退役，不可新建/执行）、`retired`（宿主不再兼容，永久只读）。`disabled` 可恢复为 `enabled`；`retired` 不自动恢复。
- 卸载 definition 只把版本置 `retired` 并从目录隐藏；不删除历史节点、不删除任务行。重新安装同 id + version 可恢复为 `enabled`。

### 2.7 完整示例（RunningHub / ComfyUI 类外部工作流）

```json
{
  "apiVersion": "zhiying.plugin/v1",
  "id": "runninghub-workflow",
  "version": "1.0.0",
  "name": "RunningHub 工作流",
  "description": "把 RunningHub 上的 ComfyUI 工作流作为画布节点执行。",
  "icon": "workflow",
  "minHostVersion": "0.1.0",
  "permissions": ["network"],
  "credential": {
    "key": "apiKey",
    "label": "RunningHub API Key",
    "header": "Authorization",
    "prefix": "Bearer "
  },
  "inputs": [
    { "key": "prompt", "label": "提示词", "resource": "text", "required": true },
    { "key": "reference", "label": "参考图", "resource": "image", "required": false }
  ],
  "output": { "key": "result", "label": "结果视频", "resource": "video" },
  "parameters": [
    {
      "key": "workflowId",
      "label": "工作流 ID",
      "type": "text",
      "required": true,
      "maxLength": 128,
      "help": "RunningHub 控制台中的工作流标识"
    },
    {
      "key": "resolution",
      "label": "分辨率",
      "type": "select",
      "required": true,
      "default": "720p",
      "options": [
        { "value": "720p", "label": "720P" },
        { "value": "1080p", "label": "1080P" }
      ]
    },
    {
      "key": "seed",
      "label": "随机种子",
      "type": "number",
      "required": false,
      "min": 0,
      "max": 2147483647,
      "step": 1
    }
  ],
  "execution": {
    "mode": "poll",
    "baseUrl": "https://api.example-workflow.test",
    "submit": {
      "method": "POST",
      "path": "/v1/workflows/{{parameters.workflowId}}/run",
      "headers": {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      "json": {
        "prompt": "{{inputs.prompt.text}}",
        "imageUrl": "{{inputs.reference.url}}",
        "resolution": "{{parameters.resolution}}",
        "seed": "{{parameters.seed}}"
      }
    },
    "poll": {
      "method": "GET",
      "path": "/v1/tasks/{{submit.taskId}}",
      "intervalSeconds": 3,
      "timeoutSeconds": 600,
      "statusPath": "/status",
      "successValues": ["SUCCESS"],
      "failureValues": ["FAILED", "CANCELLED"],
      "resultPath": "/output/videoUrl"
    },
    "response": { "taskIdPath": "/taskId" },
    "resultHosts": ["cdn.example-workflow.test"],
    "limits": {
      "maxResponseBytes": 104857600,
      "requestTimeoutMs": 30000
    }
  },
  "billing": { "mode": "fixed", "credits": 12 }
}
```

该示例只使用保留测试域名，不代表任何真实厂商端点。接入真实 RunningHub 时，管理员先把 `api.example-workflow.test` 与 CDN 主机加入允许列表，再安装 manifest；manifest 本身不能扩大允许列表。

## 3. 前端设计

### 3.1 唯一的 `plugin` kind 与节点数据

在 `WORKFLOW_NODE_KINDS` 增加 `"plugin"`（`web/lib/zhiying/workflow-types.ts:16`），并新增一个通用模板（label「插件」、`composerMode: "none"`）作为节点盒子的静态基线。`plugin` 不加入 `RETIRED_NODE_KINDS`（`web/lib/zhiying/workflow-types.ts:33`）；它是合法 active kind，退役是**按节点动态判定**的。

节点数据：

```ts
// config（标量，沿用现有 WorkflowNode.config）
{
  pluginId: "runninghub-workflow",
  pluginVersion: "1.0.0"
}

// content（新增 NodeContent 分支）
{
  kind: "plugin",
  parameters: { workflowId: "...", resolution: "720p", seed: 42 },
  status: "idle" | "queued" | "running" | "succeeded" | "failed",
  submissionId?: string,
  assetIds?: string[],
  error?: string
}
```

`WorkflowNode.config` 目前只允许 `string | number | boolean | string[]`（`web/lib/zhiying/workflow-types.ts:170`），所以参数值放 `content.parameters`，不把嵌套对象塞进 `config`。`NodeContent` 的 union 在 `web/lib/zhiying/workflow-types.ts:383` 扩展 `plugin` 分支。节点里**永远不出现** `apiKey`、`Authorization`、`headers`、`baseUrl` 或上游签名 URL。

### 3.2 前端 manifest 注册表

新增 `plugin-manifest-registry` 模块：

- `PluginManifest`：前端只保留渲染需要的字段（id/version/name/icon/inputs/output/parameters/billing），不保留 credential、execution 细节。
- `PluginManifestRegistry`：`load(catalog)`、`resolve(pluginId, version)`、`listEnabled()`、`subscribe(listener)`。
- 数据来源：`GET /api/v1/plugins/catalog`，登录后返回所有 `enabled` 版本的公开视图；不返回密钥、完整 execution 模板或允许列表。
- 加载时机：画布工作区挂载时加载一次；失败或未加载完成时，plugin 节点按退役卡渲染，不阻塞其它节点。
- 解析严格匹配 `pluginId + version`；不做 semver 范围匹配，不自动升级。
- 菜单、能力、参数表单、Agent 词汇表都只读这一份注册表，不再各自请求或硬编码。

### 3.3 `nodeCapability` 如何派生端口与连线合法性

现状：`nodeCapability(kind)` 只接收 kind（`web/lib/zhiying/node-capability-registry.ts:238`），`NODE_CAPABILITIES` 是 `Record<WorkflowNodeKind, NodeCapability>`（`web/lib/zhiying/node-capability-registry.ts:38`），`CREATABLE_NODE_KINDS` 由静态表过滤（`web/lib/zhiying/node-capability-registry.ts:243`）。plugin 需要节点身份才能查 manifest，因此做最小改造：

1. `NODE_CAPABILITIES` 增加 `plugin` 占位行：`produces: null`、`accepts: []`、`maxInputs: 0`、`generationMode: "task"`、`composer: null`、`creatable: true`。占位行只用于类型完整和静态 kind 查询，不参与 plugin 节点能力。
2. 新增重载：
   ```ts
   type NodeCapabilityInput = WorkflowNodeKind | string | Pick<WorkflowNode, "kind" | "config">;
   export function nodeCapability(input: NodeCapabilityInput): NodeCapability | null;
   ```
   - 传节点且 `kind === "plugin"`：用 `config.pluginId` + `config.pluginVersion` 查注册表；manifest 不存在、状态不是 `enabled`、`apiVersion` 不兼容或 `minHostVersion` 高于宿主 → `null`。
   - 传字符串 `"plugin"`：返回 `null`（没有 manifest 身份，按不可用处理）。
   - 传其它 kind 字符串：返回静态表行。
3. `pluginCapability(manifest)` 派生：
   ```ts
   {
     produces: manifest.output.resource,
     accepts: unique(manifest.inputs.map(i => i.resource)),
     maxInputs: manifest.inputs.length,
     generationMode: "task",
     composer: null,
     creatable: true
   }
   ```
4. 所有需要判断 plugin 的调用方改为传节点，不再传 `node.kind`：
   - `workflow-graph.connectWorkflowNodes` 当前用 `nodeCapability(source.kind)` / `nodeCapability(target.kind)`（`web/lib/zhiying/workflow-graph.ts:112`），改为传 `source` / `target`。
   - `getConnectionBlockReason` 当前用 `source.kind` / `target.kind`（`web/lib/zhiying/node-capability-registry.ts:288`），改为传节点；manifest 缺失时返回「已停用节点不可连线。」
   - `getPersistedEdgeInvalidReason` 同样改为节点级（`web/lib/zhiying/node-capability-registry.ts:316`）。
   - `nodeAcceptsInput` / `nodeProducesOutput` / `nodeHasPort` 接受节点或 kind；`plugin` 的 kind 字符串不再产生端口。
   - `referenceResourceKind(node)` 已经接收节点（`web/components/canvas/composer-reference-utils.ts:22`），内部改为 `nodeCapability(node)`。
5. `canConnectKinds` 保留给静态 kind；新增 `canConnectNodes(source, target)`，其中 `canConnectKinds` 只做 kind 级快速判断，最终以节点级为准。所有用户可见拒绝路径仍统一走 `getConnectionBlockReason`，不新增第二套提示文案。

端口显示：

- 输入端口：`manifest.inputs.length > 0`；最多 8 条入边。
- 输出端口：`manifest.output` 存在；阶段 A 永远存在且只有一个。
- 退役/未知/版本不兼容：`nodeCapability(node)` 返回 `null`，`nodeHasPort(node, side)` 返回 `false`，`WorkflowNodeCard` 走退役卡（见 3.5）。

### 3.4 菜单与可建集合

`CANVAS_CREATABLE_NODE_KINDS` 目前由静态表过滤（`web/components/create/canvas/canvas-types.ts:183`），`NODE_MENU_GROUPS` 是 19 个 kind 的静态分组（`web/components/create/canvas/workflow-node-menu.tsx:24`）。改造：

- 保留 `CANVAS_CREATABLE_NODE_KINDS` 作为「静态可建 kind」集合，新增 `plugin` 作为 kind 级可建项。
- 菜单新增「插件」分组，内容来自 `pluginManifestRegistry.listEnabled()`，每个条目显示 manifest 的 `name` 和 `icon`；搜索同时匹配插件名与描述。
- `onPick` 从只传 kind 改为可传 `{ kind: "plugin", pluginId, version }`；`addWorkflowNode` 增加同名可选参数，创建时写入 `config.pluginId` / `config.pluginVersion`，并用通用插件模板生成盒子。
- 没有已启用插件时，菜单不显示「插件」分组；不显示灰色死项。
- 现有菜单完整性测试（每个 creatable kind 恰好在一个分组）改为「静态 kind 每组覆盖 + 插件动态分组单独校验」；不能把 manifest 当成新 kind 塞进 `WORKFLOW_NODE_KINDS`。

### 3.5 插件节点卡与退役卡

`workflow-node-card.tsx` 当前用 `getWorkflowNodeTemplate(node.kind)` 判断模板；没有模板即退役卡（`web/components/create/canvas/workflow-node-card.tsx:134`、`web/components/create/canvas/workflow-node-card.tsx:136`）。plugin 有通用模板，所以不能只靠这条兜底。新增独立插件卡组件 `PluginNodeCard`，在 `WorkflowNodeCardImpl` 最前面分支：

```tsx
if (node.kind === "plugin") {
  return <PluginNodeCard node={node} ... />;
}
```

`PluginNodeCard` 内部：

1. `nodeCapability(node)` 为 `null` → 复用 `RetiredNodeCard`（`web/components/create/canvas/workflow-node-retired-card.tsx:14`），并在卡面加一行原因：「插件未安装 / 已停用 / 版本不兼容」。现有退役卡已有「可见、可选中、可删除、可拖位、无端口、不可编辑」的交互（`web/components/create/canvas/workflow-node-retired-card.tsx:8` 注释与 `web/components/create/canvas/workflow-node-retired-card.tsx:49` aria-label）。
2. manifest 可用 → 显示 manifest `name`、通用 icon、输出资源摘要和参数摘要；卡面不渲染 manifest 提供的任意 HTML。
3. 运行中显示现有 `NodeStatusBadge` / shimmer；完成后按 `output.resource` 复用图片/视频/音频预览组件。
4. 节点右键菜单对退役 plugin 只保留「定位 / 删除」；可运行 plugin 保留「执行 / 取消 / 删除」。现有上下文菜单已经对退役节点做同样收窄（`web/components/create/canvas/canvas-context-menu-items.ts:20`），复用判断即可。

### 3.6 参数表单

新增 `PluginNodePanel` 与 `PluginParameterForm` 组件（单文件 ≤300 有效行）：

- 按 manifest `parameters` 顺序渲染五类控件；只用 `web/components/ui/` 现有 `Input`、`Textarea`、`Select`、`Switch`、`Button`、`Label`，不手写控件。
- `text` / `number` / `select` / `boolean` 直接受控；`asset-ref` 复用现有资产选择器（`composer-asset-picker.tsx`）或项目资产列表，提交只写 `assetId`。
- 前端校验是体验层：必填、长度、数值范围、select 枚举；后端在提交时用同一 manifest 再校验一次，后端为准。
- 参数值写入 `content.parameters`；不写入 `config`，不写入画布顶层。
- 插件停用/卸载/版本不兼容时，面板显示退役说明，不渲染表单，不发提交请求。`node-panel-registry.tsx` 的 `default` 分支已有退役面板（`web/components/canvas/node-panel-registry.tsx:165`），plugin 分支在它之前显式处理。

### 3.7 提交入口与 Composer 的关系

插件节点不是提示词 Composer 节点：`node-local-composer.tsx` 的 `modalityFor` 会把未知 kind 落成 `"text"`（`web/components/canvas/node-local-composer.tsx:39`），如果直接把 plugin 塞进去会误走文本 Composer。因此：

- `NODE_CAPABILITIES.plugin.composer` 设为 `null`；`isLocalComposerNode`（`web/components/canvas/node-local-composer-types.ts:217`）与 `isTaskComposerNode` 都不认 plugin。
- 新增 `usePluginTask` Hook 与 `plugin-task-client` 模块，复用现有 Composer 传输层：
  - quote：`POST /api/v1/composer/quote`
  - submit：`POST /api/v1/composer/submissions`
  - poll：`GET /api/v1/composer/submissions/{id}`
  - cancel：`POST /api/v1/composer/submissions/{id}/cancel`
- 请求体用 `ComposerDraft`，新增 `modality: "plugin"`、`nodeKind: "plugin"`，`parameters` 携带：
  ```json
  {
    "pluginId": "runninghub-workflow",
    "pluginVersion": "1.0.0",
    "values": { "workflowId": "...", "resolution": "720p" },
    "inputAssetIds": { "reference": "ast_..." }
  }
  ```
  `modelId` 留空；后端按 manifest 解析价格，不查模型目录。
- 这样提交、冻结、轮询、取消、退款都还走同一条 Composer 链路；插件只是新增一个 modality，不新建第二套节点任务 API。
- `ComposerDraftMapper` 的 `MODALITIES` 当前只有四类（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerDraftMapper.java:28`），且强制 `nodeKind` 等于 `modality`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerDraftMapper.java:50`）；实现时必须把 `plugin` 加入两者，并同步 `ComposerModality` 前端类型（`web/lib/zhiying/studio-agent/types.ts:11`）与数据库 check 约束。

## 4. 后端执行链路

### 4.1 现有链路核对（实际类名与文件位置）

| 环节 | 实际实现 | 关键行为 |
| --- | --- | --- |
| 节点任务 HTTP 入口 | `ComposerGenerationController`（`backend/zhiying-backend-trigger/src/main/java/io/github/lnyocly/zhiying/trigger/http/composer/ComposerGenerationController.java:24`） | `/composer/quote`、`/composer/submissions`、`GET`、`/cancel`。 |
| 提交 Case | `ComposerGenerationCaseImpl.submit`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerGenerationCaseImpl.java:198`） | 校验项目角色、活动去重、并发闸门、报价匹配、创建 `composer_submission`、冻结积分。 |
| 项目角色闸门 | `ComposerGenerationCaseImpl.requireOwnedProject`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerGenerationCaseImpl.java:317`） | viewer 被拒绝；这是 C3 角色限制的现有落点。 |
| 冻结 | `ComposerGenerationCaseImpl.submit` 内 `credits.tryFreeze(... "composer_freeze" ...)`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerGenerationCaseImpl.java:266`） | 冻结引用是 `composer_freeze + submissionId`。 |
| Composer 派发轮询器 | `ComposerSubmissionWorker.tick`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionWorker.java:31`） | 每秒 reclaim 过期租约、取 runnable 行、claim 120s 后执行。 |
| 唯一终态写入器 | `ComposerSubmissionTerminalWriter`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionTerminalWriter.java:38`） | 成功结算、失败退款、取消退款；CAS 保证只写一次。 |
| 视频桥 | `ComposerVideoTaskBridge.defer`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerVideoTaskBridge.java:64`） | 提交租约内只创建 `generation_task`（`GenerationChargeOwner.COMPOSER`），不轮询。 |
| 生成任务提交 Case | `GenerationTaskCaseImpl.createWithReuse`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationTaskCaseImpl.java:114`） | 幂等/复用判定先于冻结，冻结先于落行/入队。 |
| 生成任务轮询器 | `GenerationJobWorker.rescan` / `runJob`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationJobWorker.java:108`、`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationJobWorker.java:164`） | DB pending 重投、队列 claim、循环推进到终态。 |
| 单任务推进 | `GenerationTaskExecutor.advance`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationTaskExecutor.java:92`） | submit → poll → 成功转存/登记/结算，失败退款/唤醒。 |
| 有界重试 | `GenerationTaskExecutor.handleProviderFailure`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationTaskExecutor.java:183`） | 可重试失败累计 `attempt_count`，指数退避写 `next_attempt_at`；不可重试立即终态。 |
| 计费 | `GenerationBilling`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationBilling.java:50`） | `gen_freeze` / `gen_settle` / `gen_refund`；按终态幂等。 |
| 积分账本 | `CreditCaseImpl.freeze/settle/refund`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/billing/CreditCaseImpl.java:79`、`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/billing/CreditCaseImpl.java:123`、`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/billing/CreditCaseImpl.java:153`） | 预留表 + 账本双写，重复调用幂等。 |
| 结果落资产 | `GeneratedAssetRegistrar.register`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/library/GeneratedAssetRegistrar.java:73`） | 写 asset + file + object 行；视频抽首帧。 |
| 视频终态回调 | `ComposerSubmissionFinalizer`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionFinalizer.java:59`） | 登记视频资产、成功收尾/失败退款、通知。 |
| 幂等/重试列 | `V64__generation_task_retry_state.sql`（`backend/zhiying-backend-app/src/main/resources/db/migration/V64__generation_task_retry_state.sql:1`） | `attempt_count`、`next_attempt_at` 持久化。 |

### 4.2 为什么插件不直接塞进 `generation_task`

`generation_task` 的模型、候选与执行器都面向视频：`VideoGenerationAdapter` 只产出 `videoUri`（`backend/zhiying-backend-domain/src/main/java/io/github/lnyocly/zhiying/domain/generation/adapter/port/VideoGenerationAdapter.java:14`），`GenerationTask` 的候选列表也是视频语义（`backend/zhiying-backend-domain/src/main/java/io/github/lnyocly/zhiying/domain/generation/model/GenerationTask.java:6`）。插件输出可能是图片、音频或文本；强行复用会导致：

- 非视频结果只能塞进 `providerMetadata`，丢失类型和资产语义；
- 把插件 HTTP 语义写进视频适配器，破坏模型中立边界；
- 未来视频链路改动会误伤插件。

因此采用「**Composer 提交与终态写入复用；上游任务表独立**」的边界：`composer_submission` 仍是节点任务的唯一提交/计费/终态事实；`plugin_node_task` 只保存插件上游的提交/轮询状态。两者通过 `submission_id` 一对一关联，终态统一回到 `ComposerSubmissionTerminalWriter`。

### 4.3 提交路径

1. 前端 `usePluginTask` 先 quote。后端 `ComposerGenerationCaseImpl.quote` 解析 manifest，价格取 `billing.credits`，不查 `ai_model_catalog`。
2. 前端展示 `GenerationConfirmCard`，用户确认后 submit。
3. `ComposerGenerationCaseImpl.submit`：
   - 角色校验：`requireOwnedProject` 已拒绝 viewer（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerGenerationCaseImpl.java:317`）；插件执行必须是 `editor` 或 `owner`。
   - 校验 quote 与当前 manifest 版本/参数指纹一致；manifest 在 quote 后被停用或改价，拒绝提交并要求重新报价。
   - 创建 `composer_submission`（`status=queued`）；
   - `credits.tryFreeze(..., "composer_freeze", submissionId)`；
   - 调用 `PluginNodeTaskBridge.defer(...)`，在**同一事务**插入 `plugin_node_task`（`status=queued`，`submission_id` 唯一）；
   - 返回 `running`，`taskId` 为 `plugin_node_task.task_id`。
4. 若 `defer` 失败：本事务回滚，`composer_submission` 与冻结都不留下；`defer` 只做 DB 写，不发 HTTP。

### 4.4 轮询与执行

新增 `PluginNodeTaskWorker`（case 层）与 `PluginExecutionAdapter`（domain port，infrastructure 实现）：

- worker 用 `@Scheduled` 固定间隔（默认 1s），先 reclaim 过期租约，再取 `next_attempt_at <= now` 且 `status in (queued, submitted, polling)` 的批次。
- claim 使用 `update ... where task_id=? and status=? and version=?` 或数据库行锁，保证多实例只执行一次；租约 TTL 120s，与 Composer worker 同语义。
- `queued` → `PluginExecutionAdapter.submit(task)`：
  - 读取精确 manifest 版本；
  - 解密凭据；
  - 解析输入资产为短时交付 URL；
  - 走 `SafeEgressClient` 发请求；
  - 取 `response.taskIdPath`，写 `provider_task_id`，状态 `submitted`。
- `submitted/polling` → `PluginExecutionAdapter.poll(task)`：
  - 走 `SafeEgressClient`；
  - 取 `poll.statusPath`，命中 `successValues` → 下载结果；命中 `failureValues` → 失败；其它 → 保持 `polling`。
- 成功：
  - 结果 URL 必须命中 `resultHosts` 且通过 SSRF 校验；
  - `SafeEgressClient` 限流读取字节（≤ `maxResponseBytes`）；
  - `StorageService.store` 落对象存储，`GeneratedAssetRegistrar.register` 登记资产（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/library/GeneratedAssetRegistrar.java:73`）；
  - 文本输出同时写 `result_json` 的 `markdown`，并登记一个 `other` 资产，保证「结果落资产」统一；
  - 调用 `ComposerSubmissionFinalizer` 的通用成功入口（见 4.6），由 `ComposerSubmissionTerminalWriter.succeed` 结算（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionTerminalWriter.java:38`）。
- 失败/超时/重试耗尽：
  - 写 `plugin_node_task.status=failed`、`error_code`、`error_message`；
  - 调用通用失败入口，由 `ComposerSubmissionTerminalWriter.fail` 退款（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionTerminalWriter.java:82`）。
- 用户取消：
  - 仅允许 `queued`（尚未提交上游）取消；`ComposerGenerationCaseImpl.cancel` 先标记 `plugin_node_task=cancelled`，再走 `ComposerSubmissionTerminalWriter.cancel` 退款（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionTerminalWriter.java:98`）。
  - 已提交上游的取消涉及上游是否可取消、是否已计费，阶段 A 先不做；见未决点 U9。

### 4.5 失败重试

- 复用 `GenerationTaskExecutor` 的语义，不重新发明：
  - 可重试：连接超时、5xx、429、上游 `PENDING` 超时未到总 deadline；
  - 不可重试：4xx（除 408/429）、manifest/凭据/SSRF 校验失败、上游明确 `FAILED`；
  - `submit` 结果未知（请求已发出但响应丢失）按不可重试处理，错误码 `plugin_outcome_unknown`，不盲目重放，直接失败退款。
- 重试参数：`maxAttempts=5`、`baseBackoffMs=2000`、`maxBackoffMs=60000`，沿用现有配置风格（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationTaskExecutor.java:59`）。
- 持久化：`attempt_count`、`next_attempt_at` 写在 `plugin_node_task` 行上，rescan/重启/多实例读同一上界；终态行吸收后续写入。
- 用户可见错误码：`plugin_timeout`、`plugin_retry_exhausted`、`plugin_provider_error`、`plugin_credential_required`、`plugin_egress_denied`、`plugin_result_too_large`、`plugin_cancelled`。错误消息不回显上游原始 body。

### 4.6 结果落资产与终态收尾

现有 `ComposerSubmissionFinalizerPort` 只有视频方法（`onVideoTaskSucceeded` / `onVideoTaskFailed`），见 `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionFinalizer.java:59` 与 `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionFinalizer.java:79`。实现时做最小泛化：

- 端口新增：
  ```java
  void onNodeTaskSucceeded(String submissionId, String modality, StorageService.StoredFile file, String text);
  void onNodeTaskFailed(String submissionId, String code, String message);
  ```
- 现有视频方法改为 `onNodeTaskSucceeded(..., "video", ...)` 的委托，行为不变。
- 插件成功时传实际 `output.resource`；`GeneratedAssetRegistrar.register` 按该 modality 写资产类型（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/library/GeneratedAssetRegistrar.java:73`）。
- 成功/失败都必须回到 `ComposerSubmissionTerminalWriter` 的同一 CAS；插件 worker 不得直接调用 `credits.settle/refund`，否则会绕过终态判重。

### 4.7 状态机

`composer_submission`（沿用现有）：

```text
queued -> running -> succeeded
                  -> failed
                  -> cancelled
```

`plugin_node_task`（新增）：

```text
queued -> submitted -> polling -> succeeded
                              -> failed
        -> cancelled
```

- `succeeded/failed/cancelled` 是终态；终态只写一次。
- `composer_submission` 的终态由 `ComposerSubmissionTerminalWriter` 的 CAS 决定；`plugin_node_task` 的终态由 worker 的 `update ... where status` 决定。两边不一致时以 `composer_submission` 已落库终态为准，worker 只做幂等空转。

## 5. 安全设计

### 5.1 凭据存储与 Y5 共用

仓库已有加密端口与实现：

- `ProviderSecretCipher`：领域端口，只有 `encrypt/decrypt`（`backend/zhiying-backend-domain/src/main/java/io/github/lnyocly/zhiying/domain/billing/adapter/port/ProviderSecretCipher.java:3`）。
- `ProviderSecretCipherAdapter`：AES/GCM/NoPadding、128-bit tag、12-byte 随机 IV、Base64(IV + ciphertext)（`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/billing/adapter/port/ProviderSecretCipherAdapter.java:16`、`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/billing/adapter/port/ProviderSecretCipherAdapter.java:41`、`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/billing/adapter/port/ProviderSecretCipherAdapter.java:59`）。
- 主密钥来自 `zhiying.provider.master-key` / `ZY_PROVIDER_MASTER_KEY`，缺失启动即失败（`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/billing/adapter/port/ProviderSecretCipherAdapter.java:22`）。这是承重配置，不允许源码默认值。

Y5（用户侧 MCP 连接）当前尚未实现：仓库只有 MCP server（`backend/zhiying-backend-trigger/src/main/java/io/github/lnyocly/zhiying/trigger/mcp/McpServerConfig.java:32`），没有用户侧 MCP 连接/凭据表；矩阵 G9/Y5 也记录为「缺」。因此共用方式是**共用加密端口、实现和主密钥管理，不共用尚不存在的 MCP 表**：

- 不新增第二套 AES 工具类；plugin 凭据服务注入同一个 `ProviderSecretCipher`。
- 新增 `plugin_credential` 表时只存 `secret_ciphertext`、`secret_last4`、`key_version`，不存明文、不存可逆的“加密后再编码”二次包装。
- 管理 API 只写不读：保存后只返回 `last4` 和 `updatedAt`；没有“查看明文”接口。
- 轮换：`key_version` 先只写 `1`；未来主密钥轮换时双读旧版本、重加密后升版本。阶段 A 不实现自动轮换，但列必须预留。
- 与 Y5 的边界：Y5 实现时复用 `ProviderSecretCipher` 和同一主密钥配置；如果 Y5 选择独立主密钥，应抽 `SecretCipher` 通用端口并保留现有适配器作为实现，而不是复制算法。

### 5.2 SSRF 防护

现有下载实现不能直接用于插件：

- `LocalStorageService.storeFromUrl` 用 `HttpClient` + `BodyHandlers.ofByteArray()`，120s 超时，无主机允许列表、无内网拒绝、无大小上限、无重定向策略（`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/library/storage/LocalStorageService.java:86`）。
- `S3StorageService.storeFromUrl` 同形（`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/library/storage/S3StorageService.java:89`）。
- `GenerationTaskExecutor` 当前直接把 provider 返回的 `videoUrl` 交给 `storeFromUrl`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationTaskExecutor.java:132`），说明现有链路默认信任 provider URL；插件不能继承这个假设。

新增 `PluginEgressGuard` / `SafeEgressClient`（infrastructure）：

1. **主机允许列表**：`plugin_egress_allowlist` 存精确 `host + port + pathPrefix`，不支持通配符。安装 manifest 时 `baseUrl` 必须命中；执行时再校验一次（防止安装后允许列表被删）。
2. **协议与形式**：只允许 `https`（管理员显式允许某主机的 `http` 时才允许）；拒绝 userinfo、IP 字面量、`localhost`、`.local`、`metadata.google.internal`、`169.254.169.254`。
3. **地址分类**：解析 host 的所有 `InetAddress`，任一命中以下即拒绝：
   - `isAnyLocalAddress`、`isLoopbackAddress`、`isLinkLocalAddress`、`isSiteLocalAddress`、`isMulticastAddress`；
   - IPv4 `0.0.0.0/8`、`100.64.0.0/10`、`127.0.0.0/8`、`169.254.0.0/16`、`172.16.0.0/12`、`192.168.0.0/16`、`198.18.0.0/15`；
   - IPv6 `::1`、`fc00::/7`、`fe80::/10`、IPv4-mapped 私网地址。
4. **DNS 重绑定**：每次请求先解析并校验，然后把连接固定到已校验的 IP；不能“校验一个 IP、HttpClient 再解析另一个”。实现上选一个 DNS 可替换的 HTTP 客户端（如 Apache HttpClient 5 的 `DnsResolver`）或封装 `SSLSocket` 手动设置 SNI + 主机名验证；禁止只做一次启动期解析。
5. **重定向**：`followRedirects(NEVER)`；任何 3xx 都按失败处理，不做“重定向到列表外主机”的例外。
6. **响应大小**：先看 `Content-Length`，超过 `maxResponseBytes` 直接拒绝；没有长度时用 `LimitedInputStream` 边读边计数，超限中止。`Content-Encoding` 只接受 `identity`，避免压缩炸弹。
7. **超时**：连接 5s；单请求取 manifest `requestTimeoutMs`（平台上限 60s）；总轮询 `poll.timeoutSeconds`；任务总时长另有 worker `maxAgeMinutes` 兜底。
8. **方法与头**：只允许 `GET|POST`；请求头白名单 `Content-Type`、`Accept`、凭据头；禁止 `Host`、`Cookie`、`Proxy-*`、`X-Forwarded-*`；URL 长度 ≤2048。
9. **结果下载**：结果 URL 也要过同一 guard，host 必须在 `resultHosts` 且命中允许列表；不能因为“这是上游返回的 URL”就跳过。
10. **内容类型**：按 `output.resource` 限制：image → `image/*`，video → `video/*`，audio → `audio/*`，text → `text/plain` 或 `application/json`；不匹配拒绝。

### 5.3 凭据不进入画布 JSON、日志或 URL

- 画布 JSON 只存 `pluginId`、`pluginVersion`、参数值、`assetId`、`submissionId`、`assetIds`；不存凭据、请求头、`baseUrl`、上游任务 URL。
- 参数表单没有 secret 控件；`ComposerDraftMapper.rejectPrivateFields` 已拦截 `apikey`、`api_key`、`authorization`、`headers`、`providerurl`、`privateheaders`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerDraftMapper.java:139`），插件路径继续复用。
- 凭据只通过服务端 `PluginCredentialService` 解密后注入请求头；不写入 `ComposerDraft`、不写入 `plugin_node_task.params_json`、不写入 `request_json`。
- 日志字段固定为 `pluginId`、`version`、`taskId`、`submissionId`、`host`、`statusCode`、`errorCode`、`durationMs`；不记录请求体、响应体、查询串、`Authorization`、`Cookie`。URL 日志只留 scheme + host + path，去掉 query/fragment。
- 上游结果 URL 可能是带签名的临时地址：只存 `assetId` / `storage://`，不把签名 URL 写进节点、任务结果或审计 metadata。
- 错误消息对外只给稳定错误码和中文可操作文案；不拼接上游原始 body。

### 5.4 允许列表管理

- 仅 `admin` 可增删改；`staff` 只读。
- 允许列表项是精确 `host + port + pathPrefix`；`pathPrefix` 用于把 CDN 限制到某个路径，避免整站开放。
- 安装 manifest 时，`baseUrl` 与 `resultHosts` 的每一项都要命中；执行时再校验，允许列表删除后旧 manifest 立即失效。
- 允许列表变更写审计；不在 manifest 中提供“自带允许列表”绕过管理员。

## 6. 管理面

### 6.1 谁能安装、启用、停用

现有角色：

- `RbacCaseImpl` 的已知角色是 `user|staff|admin`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/identity/RbacCaseImpl.java:17`）。
- 用户角色更新也只接受 `user|staff|admin`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/identity/IdentityAdminCaseImpl.java:21`）。
- `/api/v1/admin/**` 当前由 Sa-Token 统一要求 `admin` 或 `staff`（`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/identity/security/SaTokenSecurityConfig.java:24`）。

建议：

| 操作 | 角色 |
| --- | --- |
| 查看插件列表/详情/允许列表 | `staff`、`admin` |
| 安装 manifest | `admin` |
| 启用/停用/卸载版本 | `admin` |
| 写入/轮换插件凭据 | `admin` |
| 修改出站允许列表 | `admin` |
| 查看审计 | `staff`、`admin` |

实现上不要只依赖前端隐藏按钮：在 `/api/v1/admin/plugins/**` 的写方法或 case 层做 `admin` 校验；`SaTokenSecurityConfig` 的 `staff` 放行只用于读。可新增精确路由规则在通用 `/api/v1/admin/**` 之前匹配，或由 `PluginAdminCase` 显式 `StpUtil.checkRole("admin")`。两者选一，不要两套。

### 6.2 生命周期

- 安装：只接受 JSON manifest；校验通过后写 `plugin_definition` + `plugin_version`，默认 `disabled`，管理员再启用。安装不自动启用，避免误上线。
- 启用：只影响新建节点与执行；已有节点保持原版本。
- 停用：版本状态 `disabled`；已有节点按退役卡渲染，不可执行；不删除数据、不退款未完成任务（未完成任务仍按终态处理）。
- 卸载：definition 标记 `uninstalled`，版本 `retired`；目录隐藏，旧节点退役；不物理删除版本和任务，保留审计/追溯。
- 重新安装：同 id + version 内容完全一致才允许恢复；不同内容必须升版本。
- 回滚：阶段 A 不做自动回滚；管理员可重新启用旧版本，但已经升级的节点不会自动降级（节点固定版本）。

### 6.3 审计日志

复用 `AuditLogCaseImpl.record`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/operations/AuditLogCaseImpl.java:36`），表是 `operations_audit_log`（`backend/zhiying-backend-app/src/main/resources/db/migration/V6__create_ops_flags_and_audit.sql:10`）。

建议动作：

| action | 触发 | metadata |
| --- | --- | --- |
| `plugin.install` | 安装 manifest | `pluginId`, `version`, `apiVersion` |
| `plugin.enable` / `plugin.disable` | 启停版本 | `pluginId`, `version` |
| `plugin.uninstall` | 卸载 definition | `pluginId` |
| `plugin.credential.put` | 写入/轮换凭据 | `pluginId`, `keyVersion`, `last4`（只 last4） |
| `plugin.egress.update` | 允许列表变更 | `host`, `port`, `pathPrefix`, `enabled` |
| `plugin.task.submit` | 任务提交上游 | `pluginId`, `version`, `taskId`, `host` |
| `plugin.task.succeed` / `plugin.task.fail` | 任务终态 | `pluginId`, `taskId`, `errorCode` |
| `plugin.task.denied` | 角色/SSRF/凭据拒绝 | `pluginId`, `taskId`, `reasonCode` |

**不记录**：参数值、提示词、输入资产 URL、上游响应体、凭据、完整 URL query。审计粒度建议是「配置变更 + 任务终态」，不是每次 poll；poll 只进指标。

注意：`AuditLogCaseImpl.record` 写失败只 `log.warn`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/operations/AuditLogCaseImpl.java:54`），因此它是 best-effort 审计，不是合规级不可篡改账本。若后续要求不可抵赖，另做 outbox/append-only 存储，不在阶段 A 假装已满足。

### 6.4 数据库表设计草案（只写草案，不写 migration）

命名遵守后端 `{bounded_context}_{entity}` 规则（`backend/AGENTS.md:30`）。建议 5 张表：

```text
plugin_definition
  plugin_id varchar(64) primary key
  display_name varchar(120) not null
  vendor varchar(120)
  status varchar(16) not null          -- active | uninstalled
  created_at timestamptz not null
  updated_at timestamptz not null

plugin_version
  plugin_id varchar(64) not null references plugin_definition(plugin_id) on delete cascade
  version varchar(32) not null
  api_version varchar(32) not null
  min_host_version varchar(32) not null
  manifest_json jsonb not null
  status varchar(16) not null          -- installed | enabled | disabled | retired
  installed_by varchar(40) not null references identity_user(id)
  installed_at timestamptz not null
  updated_at timestamptz not null
  primary key (plugin_id, version)

plugin_credential
  credential_id varchar(40) primary key
  plugin_id varchar(64) not null references plugin_definition(plugin_id) on delete cascade
  owner_scope varchar(16) not null     -- platform | user
  owner_user_id varchar(40) references identity_user(id) on delete cascade
  secret_ciphertext text not null
  secret_last4 varchar(8) not null
  key_version int not null default 1
  enabled boolean not null default true
  created_at timestamptz not null
  updated_at timestamptz not null
  -- 平台凭据唯一：unique (plugin_id, owner_scope) where owner_scope='platform'
  -- 用户凭据唯一：unique (plugin_id, owner_scope, owner_user_id) where owner_scope='user'

plugin_node_task
  task_id varchar(64) primary key
  submission_id varchar(64) not null references composer_submission(submission_id) on delete cascade
  project_id varchar(40) not null references studio_project(id) on delete cascade
  node_id varchar(128) not null
  user_id varchar(40) not null references identity_user(id)
  plugin_id varchar(64) not null
  plugin_version varchar(32) not null
  output_resource varchar(16) not null -- text | image | video | audio
  status varchar(16) not null          -- queued | submitted | polling | succeeded | failed | cancelled
  provider_task_id varchar(255)
  params_json jsonb not null default '{}'::jsonb
  input_asset_ids jsonb not null default '{}'::jsonb
  result_json jsonb not null default '{}'::jsonb
  error_code varchar(64)
  error_message text
  attempt_count int not null default 0
  next_attempt_at timestamptz
  created_at timestamptz not null
  updated_at timestamptz not null
  completed_at timestamptz
  unique (submission_id)
  -- foreign key (plugin_id, plugin_version) references plugin_version(plugin_id, version)

plugin_egress_allowlist
  allowlist_id varchar(40) primary key
  host varchar(255) not null
  port int not null
  path_prefix varchar(255) not null default '/'
  enabled boolean not null default true
  updated_by varchar(40) not null references identity_user(id)
  created_at timestamptz not null
  updated_at timestamptz not null
  unique (host, port, path_prefix)
```

补充约束：

- `plugin_node_task.params_json` 只存 manifest 参数值和 `assetId`，不存凭据、URL、请求头。
- `plugin_node_task` 的状态/资源类型用 check 约束；索引 `(status, next_attempt_at)` 供 worker 取活。
- `plugin_version` 的 manifest 内容不重复拆列；查询字段（apiVersion、minHostVersion、name）可冗余为列，避免每次解析 JSON。
- `plugin_definition` 的 `status` 只表达 definition 生命周期；具体版本是否可执行看 `plugin_version.status`。
- 不写 migration 文件；实现任务再按仓库 Flyway 顺序新增。

### 6.5 管理 API 草案

| 方法 | 路径 | 角色 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/admin/plugins` | staff/admin | 列表（definition + versions + status）。 |
| POST | `/api/v1/admin/plugins` | admin | 安装 manifest；默认 disabled。 |
| POST | `/api/v1/admin/plugins/{id}/versions/{version}/enable` | admin | 启用版本。 |
| POST | `/api/v1/admin/plugins/{id}/versions/{version}/disable` | admin | 停用版本。 |
| DELETE | `/api/v1/admin/plugins/{id}` | admin | 卸载 definition（逻辑退役）。 |
| PUT | `/api/v1/admin/plugins/{id}/credential` | admin | 写入/轮换凭据；只回 last4。 |
| GET | `/api/v1/admin/plugin-egress` | staff/admin | 允许列表。 |
| PUT | `/api/v1/admin/plugin-egress` | admin | 替换允许列表。 |
| GET | `/api/v1/plugins/catalog` | 登录用户 | 已启用 manifest 的公开视图，供画布/Agent。 |

## 7. Agent 词汇表与执行审批

### 7.1 当前实现

- 前端 `workspaceNodeKinds` 从静态 `NODE_CAPABILITIES` 的 `creatable` 集合派生（`web/lib/zhiying/agent-operation-model.ts:408`），`agentNodeKinds()` 返回同一集合（`web/lib/zhiying/agent-operation-model.ts:413`），`resolveBackendNodeKind` 只认这个集合（`web/lib/zhiying/agent-operation-model.ts:448`）。
- 后端 `HostStudioToolExecutor` 的 `workspace_propose_ops` 规范目前只描述 `add-node {nodeKind, title?, detail?, config?}`（`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/HostStudioToolExecutor.java:106`）。
- 生成工具 `request_generation` 是独立审批工具（`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/HostStudioToolExecutor.java:135`），审批通过后由 `StudioAgentApprovalSupport` 创建任务（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/StudioAgentApprovalSupport.java:110`、`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/StudioAgentApprovalSupport.java:164`）。
- MCP server 只提供 server 面（`backend/zhiying-backend-trigger/src/main/java/io/github/lnyocly/zhiying/trigger/mcp/McpServerConfig.java:32`）；`McpToolRegistry` 的节点 kind 列表是手写旧表，含 `shot` / `frame-analysis`，且没有新 kind（`backend/zhiying-backend-trigger/src/main/java/io/github/lnyocly/zhiying/trigger/mcp/McpToolRegistry.java:48`）。

### 7.2 已启用插件如何暴露

- 仍只有一个 kind `plugin`；不把每个插件变成新 kind。
- 前端 `agentNodeKinds()` 继续返回静态 creatable 集合（包含 `plugin`）；`add-node` 的 payload 增加 `pluginId`、`pluginVersion`。Agent 需要先读插件目录：
  - 新只读工具 `plugin_catalog`：返回 `pluginId`、`version`、`name`、`description`、`inputs`、`output`、`parameters` 公开 schema、`credits`；不返回凭据、baseUrl、允许列表。
  - 该工具的数据源与画布 `GET /api/v1/plugins/catalog` 同源，不能各自维护。
- `workspace_propose_ops` 的 `add-node` 文档扩展为：
  ```text
  add-node {nodeKind:"plugin", pluginId, pluginVersion, title?, detail?, config?}
  ```
  `pluginId` 缺失或未启用 → 该 op 被跳过，不落成 `text` 节点，也不猜。
- 前端 `resolveBackendNodeKind` 对 `"plugin"` 原样承认；`agentNodeLabels` 增加 `plugin: "插件"`；`preview`/apply 时把 `pluginId`、`pluginVersion` 写进 `config`，参数写进 `content.parameters`。
- MCP 的 `canvas.createNode` 可以创建 plugin 节点，但必须校验 manifest 已启用；MCP 的节点 kind 白名单改为从共享后端目录派生，删除手写旧表，避免第三个真源。

### 7.3 执行审批

阶段 A 新增一个 Agent 写工具 `request_plugin_execution`：

```json
{
  "projectId": "prj_...",
  "nodeId": "node_...",
  "pluginId": "runninghub-workflow",
  "pluginVersion": "1.0.0",
  "parameters": { "workflowId": "...", "resolution": "720p" }
}
```

流程：

1. Agent 调用 `request_plugin_execution`；`HostStudioToolExecutor` 在 `read_only` 模式直接拒绝（现有 `readOnlyBlock`，`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/HostStudioToolExecutor.java:199`）。
2. 非只读模式抛 `AgentApprovalRequiredException`，run 进入 `waiting_approval`，SSE 推审批卡；审批卡复用 `GenerationConfirmCard`，显示插件名、版本、参数摘要和 `credits`（`web/components/canvas/generation-confirm-card.tsx:51`）。
3. 用户批准后 `StudioAgentApprovalSupport.deliverApproval`：
   - 校验 wait 属于当前 session/user（现有逻辑，`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/StudioAgentApprovalSupport.java:110`）；
   - 用 `waitId` 作为幂等键创建 `composer_submission` + `plugin_node_task`，并冻结积分；
   - 把 `taskId` 写入 delivery，工具返回 `submitted` 并挂 `ASYNC_OPERATION`；任务终态由现有 `GenerationTerminalEffects` 唤醒 run。
4. 用户拒绝：不创建任务、不冻结积分，工具返回 declined，Agent 不得自动重试同一请求。
5. `auto` 权限模式仍要求插件执行审批；插件执行有外部副作用和凭据使用，不能沿用 `auto` 自动放行。阶段 A 建议在 `readOnlyBlock` 之外再加一条：`request_plugin_execution` 永远 `requireApproval`，与权限模式无关。
6. 审批授权只在“同一 toolName + 同一参数 map”的恢复回合有效（现有 `grantFor` 语义，`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/HostStudioToolExecutor.java:422`）；参数被篡改则重新审批。

## 8. 分期与拆包建议

阶段 A 拆成 5 个实现 PR；本文档是 PR0（设计，不写代码）。依赖关系：PR1 → PR2/PR3 并行 → PR4 → PR5。

| PR | 范围 | 依赖 | 验收证据 |
| --- | --- | --- | --- |
| PR1 Manifest 与目录 | manifest DTO/校验器、`plugin_definition`/`plugin_version`/`plugin_egress_allowlist` 表、管理员安装/启停 API、`GET /plugins/catalog`、审计 | 无 | validator 单测覆盖每个拒绝分支；admin API 鉴权测试（staff 写 403）；`mvn test -f backend/pom.xml`；`ha doc status --json`。 |
| PR2 前端节点与退役 | `plugin` kind、通用模板、manifest registry、`nodeCapability(node)`、端口/连线改造、菜单动态分组、`PluginNodeCard`、退役卡、参数表单 | PR1 | `npm run lint --prefix web`；`npm run build --prefix web`；单测覆盖 manifest 缺失/停用/版本不兼容 → 退役；连线正反例；菜单完整性。 |
| PR3 后端执行与安全 | `plugin_node_task` 表、`PluginNodeTaskBridge`、`PluginNodeTaskWorker`、`PluginExecutionAdapter`、`PluginEgressGuard`/`SafeEgressClient`、凭据服务、结果落资产、终态/退款、取消 | PR1；PR2 可并行 | `mvn test -f backend/pom.xml`；SSRF 单测（回环/私网/DNS 重绑定/重定向/超大响应/超时）；假上游集成测试（sync/poll/失败/重试/退款/取消）；资产登记断言。 |
| PR4 Agent/MCP | `plugin_catalog`、`request_plugin_execution`、`workspace_propose_ops` plugin 字段、审批/幂等、MCP 节点目录改为共享源 | PR2、PR3 | Agent 词汇表单测；审批通过/拒绝/重复 waitId 单测；`mvn test`；前端 lint/build。 |
| PR5 RunningHub 官方实例 | 真实 manifest fixture（用测试域名/测试凭据）、允许列表种子、端到端假上游、运维文档 | PR1–PR4 | e2e：安装→启用→建节点→执行→轮询→资产落库→退款失败路径；manifest 校验通过；审计记录可见；无密钥泄漏 grep。 |

拆包原则：

- PR1 先落「数据与校验」，不碰画布渲染；这样 PR2/PR3 可以并行。
- PR2 不依赖 PR3 的真实上游，用本地 manifest fixture 渲染退役/正常两态。
- PR3 不依赖 PR2 的 UI，用 API/worker 集成测试验收。
- PR4 必须等前两者，因为审批要同时引用 manifest 与任务创建。
- PR5 只加官方 manifest 和 e2e，不再改核心协议；真实厂商差异用 manifest 字段表达，不写专属代码。

## 9. 未决点清单

| ID | 问题 | 可选方案 | 推荐 | 理由 |
| --- | --- | --- | --- | --- |
| U1 | 计费模型：按次固定点数还是按上游返回用量 | A. 每次固定点数；B. 按上游 usage；C. 先固定、结果记录 usage 供后续 | **A + 记录 usage** | quote 必须在提交前给出确定金额，现有 `CreditCaseImpl` 的 freeze 也是定额；上游 usage 不可在冻结前可靠获得。阶段 A 只接受 `billing.mode=fixed`，把上游 usage 写 `result_json` 供未来定价，不参与结算。 |
| U2 | 插件执行是否受 C3 角色限制 | A. 所有项目成员可执行；B. 仅 owner；C. editor+ | **C（editor+，viewer 只读）** | 与现有 `requireOwnedProject` 的生成权限一致（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerGenerationCaseImpl.java:317`），viewer 可看/删节点但不能花钱调用外部服务；服务端 `ProjectAccessGuard.requireAccess(projectId, ROLE_EDITOR)` 权威判定，前端只做提示。 |
| U3 | 审计粒度 | A. 每次 poll；B. 配置变更 + 任务终态；C. 只配置变更 | **B** | 每次 poll 会产生大量噪声且无调查价值；安装/启停/凭据/允许列表和任务 submit/succeed/fail/cancel 已覆盖“谁改了什么、谁花了钱”。 |
| U4 | 插件走 Composer 新 modality 还是独立 API | A. 新增 `plugin` modality 复用 Composer；B. 新建 `/plugin-tasks` 全套 API | **A** | 复用提交、冻结、终态 CAS、退款、轮询、并发闸门；代价是改 `ComposerDraftMapper`、`ComposerModelPolicy`、DB check 约束和前端类型，范围可控。B 会产生第二套节点任务链路，违背单一实现。 |
| U5 | `McpToolRegistry` 节点 kind 列表已漂移 | A. 继续手写；B. 从共享后端目录派生；C. 删除 MCP 建节点能力 | **B** | 现有表含已退役 `shot` / `frame-analysis`，缺新 kind（`backend/zhiying-backend-trigger/src/main/java/io/github/lnyocly/zhiying/trigger/mcp/McpToolRegistry.java:48`）；插件再手写一份必然漂移。抽一个后端 `CanvasNodeKindCatalog`，Web/MCP/Agent 共用。 |
| U6 | 现有 `storeFromUrl` 无 SSRF/大小/重定向防护 | A. 直接复用；B. 在 `storeFromUrl` 内加 guard；C. 新增 `SafeEgressClient`，插件只用它 | **C，并逐步把现有调用迁到 B** | 插件结果 URL 是外部输入，直接复用 `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/library/storage/LocalStorageService.java:86` / `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/library/storage/S3StorageService.java:89` 会把内网暴露给上游。先在插件路径建安全客户端，再评估是否把视频链路也迁过去，避免一次改太多。 |
| U7 | 插件凭据主密钥轮换 | A. 不预留；B. `key_version` + 双读；C. 每插件独立密钥 | **B** | 现有 `ProviderSecretCipherAdapter` 只有一个主密钥，没有版本；加列成本低，未来轮换不必重建表。阶段 A 不实现自动轮换。C 会增加密钥管理面，暂不需要。 |
| U8 | 多输出 / `timeline` 输出 | A. 阶段 A 支持；B. 拒绝，阶段 B 再做 | **B** | 当前画布一个输出端口，`timeline` 没有插件物化契约；强行支持会改边模型和资产模型。阶段 A 单输出 `text/image/video/audio` 已覆盖 RunningHub/ComfyUI 主流程。 |
| U9 | 已提交上游后用户取消，是否退款 | A. 一律退款；B. 只允许提交前取消；C. 上游确认取消才退款 | **B（阶段 A）** | 现有 `ComposerSubmissionTerminalWriter.cancel` 一律退款（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionTerminalWriter.java:98`），但上游可能已计费；阶段 A 先只允许 `queued` 取消，已提交任务只走成功/失败/超时终态。C 需要上游取消协议，留到后续。 |
| U10 | Agent `auto` 模式是否自动执行插件 | A. 自动；B. 永远审批 | **B** | 插件执行有外部副作用、凭据使用和费用；与 `request_generation` 的审批语义一致（`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/HostStudioToolExecutor.java:353`）。`auto` 只放行画布结构写入，不放行插件执行。 |
| U11 | 审计写失败只 warn，是否合规 | A. 接受；B. 加 outbox；C. 拒绝执行 | **A（阶段 A）+ 记录风险** | `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/operations/AuditLogCaseImpl.java:54` 是 best-effort；合规不可抵赖需要独立存储和投递保证，超出阶段 A。若企业客户要求，另立任务做 outbox。 |
| U12 | 插件版本停用后旧节点是否自动升级 | A. 自动升最新；B. 固定版本，旧节点退役 | **B** | 节点数据必须可复现；自动升级会让同一画布在不同时间产生不同结果。管理员可手动新建新版节点，旧节点保留。 |

### 9.1 核对代码中新发现的问题

1. **Composer 只允许四种 modality**：`ComposerDraftMapper.MODALITIES` 是 `text/image/video/audio`（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerDraftMapper.java:28`），数据库 `composer_submission` 的 check 也只允许四种（`backend/zhiying-backend-app/src/main/resources/db/migration/V14__composer_generation_v1.sql:41`）。插件走 Composer 必须同步改类型、数据库约束和前端 `ComposerModality`（`web/lib/zhiying/studio-agent/types.ts:11`），否则提交会在 mapper 层被拒。
2. **Composer 要求 `nodeKind == modality`**：`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerDraftMapper.java:50` 强制相等。插件节点 kind 是 `plugin`，所以 modality 必须也是 `plugin`；不能把 plugin 伪装成 `image`/`video`。
3. **`ComposerModelPolicy` 只认模型目录**：`resolve` 从 `ai_model_catalog` 取行、校验 modality 和 creditCost（`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerModelPolicy.java:48`）。插件不是模型，必须加 manifest 分支，否则 quote 会报 `model_unavailable`。
4. **`GenerationTask` 是视频类型**：`VideoGenerationAdapter` 与 `GenerationTask` 的候选都是视频（`backend/zhiying-backend-domain/src/main/java/io/github/lnyocly/zhiying/domain/generation/adapter/port/VideoGenerationAdapter.java:14`、`backend/zhiying-backend-domain/src/main/java/io/github/lnyocly/zhiying/domain/generation/model/GenerationTask.java:6`）。插件不要硬塞；新增 `plugin_node_task` 是必要的边界，不是重复造轮子。
5. **`storeFromUrl` 当前无 SSRF 防护**：`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/library/storage/LocalStorageService.java:86` / `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/library/storage/S3StorageService.java:89` 直接 `URI.create` + `BodyHandlers.ofByteArray()`，120s 超时，无允许列表、无大小上限、无重定向策略；`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationTaskExecutor.java:132` 已把 provider URL 直接交给它。插件结果下载不能复用这条路径，除非先加 guard。
6. **`McpToolRegistry` 的 kind 列表已过期**：`backend/zhiying-backend-trigger/src/main/java/io/github/lnyocly/zhiying/trigger/mcp/McpToolRegistry.java:48` 仍含 `shot` / `frame-analysis`，且缺少 `drawing`、`batch-table` 等新 kind；Agent/MCP 的 plugin 暴露必须改为共享目录，不能在这张表上再加一行。
7. **前端 `workflow-node-card` 的退役判断是“无模板”**：`workflow-node-card.tsx:134` 用 `getWorkflowNodeTemplate` 判断；plugin 有通用模板，必须在模板分支前显式判断 manifest，否则停用插件会渲染成正常卡并可点执行。
8. **`nodeCapability` 的 kind-only 签名无法表达 plugin**：`node-capability-registry.ts:238` 只看 kind；`workflow-graph.ts:112` 等调用方只传 kind。必须改成节点级查询，否则 plugin 的端口/连线永远退化为占位行。
9. **`node-local-composer` 会把未知 kind 落成文本**：`node-local-composer.tsx:39` 的 `modalityFor` 对非 image/video/audio 返回 `"text"`；plugin 不能复用这个 hook，否则会误走文本 Composer。
10. **`ComposerSubmissionFinalizer` 是视频专用**：`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionFinalizer.java:59` / `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionFinalizer.java:79` 只接收 `StoredFile` 并登记 `"video"`；插件需要泛化 modality，否则图片/音频/文本结果会被登记成视频。
11. **`AuditLogCaseImpl` 写失败只 warn**：`backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/operations/AuditLogCaseImpl.java:54`；插件安装/凭据变更不能把它当唯一合规证据。
12. **`ProviderSecretCipherAdapter` 没有密钥版本**：`backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/billing/adapter/port/ProviderSecretCipherAdapter.java:16` 单密钥；插件表预留 `key_version`，但适配器本身还没有轮换语义；阶段 A 先接受，未来抽通用 `SecretCipher` 时一并处理。

## 10. 实现验收清单

### 10.1 Manifest / 管理面

- [ ] 非法 `apiVersion`、`id`、`version`、`icon`、`permissions`、`inputs`、`parameters`、`execution`、`billing` 均有明确错误码。
- [ ] 同 id + version 不同内容被拒绝；不同 version 可共存。
- [ ] 安装默认 disabled；staff 调写接口 403；admin 成功。
- [ ] 允许列表外的 `baseUrl` / `resultHosts` 安装失败。
- [ ] 停用/卸载后 catalog 不再返回该版本，旧节点仍能读到 `pluginId/version`。

### 10.2 前端

- [ ] `plugin` 是唯一新增 kind；没有为某个插件新增 kind。
- [ ] 已启用 manifest 出现在菜单；未启用不出现。
- [ ] manifest 缺失/停用/版本不兼容 → 退役卡，无端口，可选中/删除，数据保留。
- [ ] 端口/连线按 manifest `inputs`/`output` 派生；非法边有统一中文原因。
- [ ] 参数表单只出现五类控件；没有任意 HTML/JS。
- [ ] 提交走 Composer quote/submit；没有第二套节点任务 API。

### 10.3 后端

- [ ] quote 价格来自 manifest，不查模型目录；manifest 变更后旧 quote 被拒。
- [ ] submit 只创建 `composer_submission` + `plugin_node_task`，不发 HTTP。
- [ ] worker 支持 sync/poll、超时、重试、不可重试码、终态 CAS。
- [ ] 成功结果落对象存储 + 项目资产；图片/视频/音频/文本 modality 正确。
- [ ] 失败/超时/重试耗尽退款；取消（queued）退款；无重复资金行。
- [ ] SSRF：回环、私网、链路本地、元数据、DNS 重绑定、重定向、超大响应、超时、非白名单 host 全部拒绝。
- [ ] 凭据不出现在画布 JSON、任务行、日志、URL；管理 API 只回 last4。

### 10.4 Agent / MCP

- [ ] `plugin_catalog` 返回已启用 manifest；不返回凭据/允许列表。
- [ ] `add-node` 支持 pluginId/version；缺失或未启用时跳过，不落 text。
- [ ] `request_plugin_execution` 永远审批；批准创建任务并冻结，拒绝不创建。
- [ ] 重复 waitId 不重复创建任务/扣费。
- [ ] MCP 节点 kind 列表不再手写，plugin 创建校验 manifest。

## 11. 代码落点索引

以下引用均已按 `文件:行号` 核对；完整核对输出见任务包 closeout 与 artifacts/code-reference-evidence.txt。

| 落点 | 用途 |
| --- | --- |
| `web/lib/zhiying/workflow-types.ts:16` | 节点 kind 白名单，新增 `plugin` 的唯一位置。 |
| `web/lib/zhiying/workflow-types.ts:33` | 静态退役表；plugin 不加入，退役按 manifest 动态判定。 |
| `web/lib/zhiying/workflow-types.ts:383` | `NodeContent` union，新增 plugin 内容分支。 |
| `web/lib/zhiying/node-capability-registry.ts:38` | 静态能力表；plugin 占位行。 |
| `web/lib/zhiying/node-capability-registry.ts:238` | `nodeCapability` 改造为节点级查询。 |
| `web/lib/zhiying/node-capability-registry.ts:279` | 统一连线拒绝原因。 |
| `web/lib/zhiying/workflow-graph.ts:112` | 连线当前按 kind 查能力，需改为节点级。 |
| `web/components/create/canvas/workflow-node-card.tsx:134` | 无模板退役兜底；plugin 需在模板前分支。 |
| `web/components/create/canvas/workflow-node-retired-card.tsx:14` | 退役卡复用。 |
| `web/components/create/canvas/canvas-types.ts:183` | 可建集合派生。 |
| `web/components/create/canvas/workflow-node-menu.tsx:24` | 静态菜单分组；新增插件动态组。 |
| `web/components/canvas/node-panel-registry.tsx:165` | 退役面板兜底；plugin 面板需前置。 |
| `web/components/canvas/node-local-composer.tsx:39` | 未知 kind 落文本；plugin 不复用此入口。 |
| `web/lib/zhiying/agent-operation-model.ts:408` | Agent 可建 kind 集合。 |
| `web/lib/zhiying/agent-operation-model.ts:448` | 后端 op kind 解析。 |
| `web/lib/zhiying/studio-agent/types.ts:11` | `ComposerModality`，新增 plugin。 |
| `backend/zhiying-backend-trigger/src/main/java/io/github/lnyocly/zhiying/trigger/http/composer/ComposerGenerationController.java:24` | 节点任务 quote/submit 入口。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerGenerationCaseImpl.java:198` | 提交 Case。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerGenerationCaseImpl.java:266` | `composer_freeze` 冻结。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerGenerationCaseImpl.java:317` | viewer 拒绝；C3 角色限制落点。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionWorker.java:31` | Composer 派发轮询器。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionTerminalWriter.java:38` | 成功结算 CAS。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionTerminalWriter.java:82` | 失败退款。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionTerminalWriter.java:98` | 取消退款。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerVideoTaskBridge.java:64` | 视频桥模式；插件桥参照。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerSubmissionFinalizer.java:59` | 视频成功终态；需泛化。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationTaskCaseImpl.java:114` | 生成任务提交 Case（视频参考）。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationJobWorker.java:108` | 生成任务 rescan。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationJobWorker.java:164` | 生成任务单任务循环。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationTaskExecutor.java:92` | submit → poll → 终态。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationTaskExecutor.java:183` | 有界重试/退避。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/generation/GenerationBilling.java:50` | `gen_freeze`。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/billing/CreditCaseImpl.java:79` | 积分冻结。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/billing/CreditCaseImpl.java:123` | 积分结算。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/billing/CreditCaseImpl.java:153` | 积分退款。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/library/GeneratedAssetRegistrar.java:73` | 结果登记项目资产。 |
| `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/billing/adapter/port/ProviderSecretCipherAdapter.java:16` | AES-GCM 实现；与 Y5 共用。 |
| `backend/zhiying-backend-domain/src/main/java/io/github/lnyocly/zhiying/domain/billing/adapter/port/ProviderSecretCipher.java:3` | 凭据加密端口。 |
| `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/library/storage/LocalStorageService.java:86` | 现有 URL 下载无 SSRF guard。 |
| `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/library/storage/S3StorageService.java:89` | 同上（S3 实现）。 |
| `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/identity/security/SaTokenSecurityConfig.java:24` | admin/staff 路由。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/operations/AuditLogCaseImpl.java:36` | 审计写入。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/identity/RbacCaseImpl.java:17` | 角色集合。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/identity/IdentityAdminCaseImpl.java:21` | 用户角色集合。 |
| `backend/zhiying-backend-trigger/src/main/java/io/github/lnyocly/zhiying/trigger/mcp/McpServerConfig.java:32` | 仅 MCP server，无用户侧连接。 |
| `backend/zhiying-backend-trigger/src/main/java/io/github/lnyocly/zhiying/trigger/mcp/McpToolRegistry.java:48` | 手写 kind 表已漂移。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/studio/ProjectAccessGuard.java:35` | editor+ 权限判定。 |
| `backend/zhiying-backend-domain/src/main/java/io/github/lnyocly/zhiying/domain/studio/adapter/repository/ProjectRepository.java:9` | owner/editor/viewer 角色。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerDraftMapper.java:28` | 四模态限制。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerDraftMapper.java:50` | `nodeKind == modality` 约束。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/composer/ComposerModelPolicy.java:48` | 模型目录解析；插件需分支。 |
| `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/HostStudioToolExecutor.java:106` | `workspace_propose_ops` 规范。 |
| `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/HostStudioToolExecutor.java:135` | `request_generation` 审批工具。 |
| `backend/zhiying-backend-infrastructure/src/main/java/io/github/lnyocly/zhiying/infrastructure/agent/runtime/HostStudioToolExecutor.java:353` | 审批通过后创建任务。 |
| `backend/zhiying-backend-case/src/main/java/io/github/lnyocly/zhiying/cases/agent/StudioAgentApprovalSupport.java:110` | 审批交付入口。 |
| `backend/zhiying-backend-app/src/main/resources/db/migration/V14__composer_generation_v1.sql:41` | composer 表/模态约束。 |
| `backend/zhiying-backend-app/src/main/resources/db/migration/V52__ai_user_credential.sql:3` | 现有用户凭据表，可参照加密列。 |
| `backend/zhiying-backend-app/src/main/resources/db/migration/V64__generation_task_retry_state.sql:1` | 重试列语义。 |
| `backend/zhiying-backend-app/src/main/resources/db/migration/V6__create_ops_flags_and_audit.sql:10` | 审计表。 |

## 12. 结论

阶段 A 的关键不是“把第三方工作流画到画布上”，而是把**插件能力限制在声明式数据里**：manifest 是唯一协议，Composer 是唯一节点任务入口，`plugin_node_task` 是唯一插件上游状态，`ComposerSubmissionTerminalWriter` 是唯一积分终态，`SafeEgressClient` 是唯一出站通道，退役卡是唯一停用表现。只要这五条边界不被打破，RunningHub/ComfyUI 只是 manifest 的不同实例，不需要为每家写专属前后端代码。

实现前需人工裁决第 9 节 U1–U12，尤其是 U1（固定计费）、U2（editor+）、U4（Composer modality）和 U6（SSRF 客户端）。这四项决定会改变拆包顺序和数据库草案。
