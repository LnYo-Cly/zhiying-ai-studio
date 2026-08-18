-- Grok 官方网关接入：平台实例 + 模型目录 + 路由 + 能力 + 定价。
--
-- 本迁移**不写任何密钥**。API Key 属运营商配置，由 Admin 表单或 ProviderSeeder
-- 读环境变量后加密写入 ai_provider_credential.secret_ciphertext（AES-GCM）。
--
-- 上游形状以 2026-08-19 真机实测为准（http://117.55.234.40:8000）：
--   * 文本  ：POST v1/chat/completions（OpenAI 兼容）
--   * 图生成：POST v1/images/generations，返回 data[].url 或 b64_json
--   * 图编辑：同一 generations 端点 + image / images 字段；v1/images/edits 不可用
--   * 视频  ：POST v1/videos/generations（JSON）→ 只返回 request_id；
--             轮询 GET v1/videos/{request_id}，失败也返回 HTTP 200 + body.error
--   * 已知限制：aspect_ratio 被忽略；lite 图模型不支持 stream；视频无 stream 参数
--   * 返回媒体 URL 主机为 127.0.0.1，消费方必须改写为 provider base_url

-- 1. 平台：Grok 网关是 OpenAI 兼容协议，复用既有 openai 平台，不新建协议家族。
insert into ai_platform (platform_code, display_name, protocol, enabled, created_at, updated_at)
values ('openai', 'OpenAI', 'openai_chat_completions', true, now(), now())
on conflict (platform_code) do nothing;

-- 2. 提供商实例（base_url 属非密钥运营配置，可在 Admin 修改）
insert into ai_provider_instance (id, platform_id, display_name, base_url, enabled, sort_order, created_at, updated_at)
select 'grok', p.id, 'Grok 官方网关', 'http://117.55.234.40:8000/', true, 10, now(), now()
from ai_platform p
where p.platform_code = 'openai'
on conflict (id) do nothing;

-- 3. 模型目录
--    grok-imagine-image / -quality 故意不登记：真机 429 额度耗尽，只用 lite。
insert into ai_model_catalog
    (id, modality, provider_instance_id, protocol, display_name, context_window_tokens,
     supports_vision, supports_tools, enabled, credit_cost, min_model_tier, metadata_json)
values
('grok-4.5', 'chat', 'grok', 'openai_chat_completions', 'Grok 4.5', null, true, true, true, 1, 'free',
 '{"via":"ai4j-chat","multimodal":true}'::jsonb),
('grok-imagine-image-lite', 'image', 'grok', 'provider_native', 'Grok Imagine 图片 (Lite)', null, true, false, true, 10, 'basic',
 '{"via":"ai4j-image","supportsEdit":true,"editEndpoint":"images/generations","rewriteLoopbackHost":true,"ignoresAspectRatio":true,"supportsStream":false}'::jsonb),
('grok-imagine-video', 'video', 'grok', 'provider_native', 'Grok Imagine 视频', null, false, false, true, 50, 'standard',
 '{"via":"ai4j-video","platform":"grok","createPath":"v1/videos/generations","pollPath":"v1/videos/{request_id}","taskIdField":"request_id","failureInHttp200":true,"supportsStream":false}'::jsonb)
on conflict (id) do nothing;

-- 4. 路由：模型 × 模态 × 操作 → 实例。credential_id 留空表示用实例默认凭证。
--    ai_model_route.operation 只允许 generate/translate/polish/rewrite，
--    因此“图片编辑”不建独立 operation，而是用 capability.generation_type 表达。
--    V22 把 route/capability 的唯一约束换成了 COALESCE 表达式索引，列式
--    ON CONFLICT 目标匹配不上（42P10），因此这里改用表达式目标。
insert into ai_model_route
    (route_id, model_id, provider_instance_id, credential_id, modality, operation,
     priority, enabled, created_at, updated_at)
select left('route_' || md5(m.id || ':grok:' || op.operation), 64),
       m.id,
       'grok',
       null,
       case when m.modality = 'chat' then 'text' else m.modality end,
       op.operation,
       0,
       true,
       now(),
       now()
from ai_model_catalog m
cross join lateral (
    select unnest(case when m.modality = 'chat'
        then array['generate', 'translate', 'polish', 'rewrite']
        else array['generate'] end) as operation
) op
where m.provider_instance_id = 'grok'
on conflict (model_id, modality, operation, provider_instance_id, coalesce(credential_id, ''))
    do nothing;

-- 5. 能力：文本四操作 × 引用槽；图片 generate + image_edit；视频文生/图生。
insert into ai_model_capability
    (capability_id, model_id, operation, reference_slot, generation_type, created_at, updated_at)
select left('cap_' || md5(m.id || ':' || op.operation || ':' || slot.reference_slot), 64),
       m.id, op.operation, slot.reference_slot, null, now(), now()
from ai_model_catalog m
cross join lateral (select unnest(array['generate', 'translate', 'polish', 'rewrite']) as operation) op
cross join lateral (select unnest(array['reference', 'text', 'image']) as reference_slot) slot
where m.id = 'grok-4.5'
on conflict (model_id, operation, coalesce(reference_slot, ''), coalesce(generation_type, ''))
    do nothing;

insert into ai_model_capability
    (capability_id, model_id, operation, reference_slot, generation_type, parameter_schema, created_at, updated_at)
values
(left('cap_' || md5('grok-imagine-image-lite:generate:text'), 64), 'grok-imagine-image-lite', 'generate', 'text', null,
 '{"n":{"type":"integer","min":1,"max":4},"response_format":{"enum":["url","b64_json"]}}'::jsonb, now(), now()),
(left('cap_' || md5('grok-imagine-image-lite:generate:image:edit'), 64), 'grok-imagine-image-lite', 'generate', 'image', 'image_edit',
 '{"image":{"type":"string"},"images":{"type":"array"}}'::jsonb, now(), now()),
(left('cap_' || md5('grok-imagine-video:generate:text'), 64), 'grok-imagine-video', 'generate', 'text', 'text-to-video',
 '{"duration":{"type":"integer"},"resolution":{"type":"string"}}'::jsonb, now(), now()),
(left('cap_' || md5('grok-imagine-video:generate:first-frame'), 64), 'grok-imagine-video', 'generate', 'first-frame', 'first-frame',
 '{"image":{"type":"string"}}'::jsonb, now(), now()),
(left('cap_' || md5('grok-imagine-video:generate:reference'), 64), 'grok-imagine-video', 'generate', 'reference', 'multi-reference',
 '{"reference_images":{"type":"array"}}'::jsonb, now(), now())
on conflict (model_id, operation, coalesce(reference_slot, ''), coalesce(generation_type, ''))
    do nothing;

-- 6. 定价：从 catalog.credit_cost 展开一行当前生效价。
insert into ai_model_pricing
    (pricing_id, model_id, operation, credits, effective_from, created_at, updated_at)
select left('price_' || md5(m.id || ':' || op.operation || ':grok'), 64),
       m.id, op.operation, greatest(0, coalesce(m.credit_cost, 0)), now(), now(), now()
from ai_model_catalog m
cross join lateral (
    select unnest(case when m.modality = 'chat'
        then array['generate', 'translate', 'polish', 'rewrite']
        else array['generate'] end) as operation
) op
where m.provider_instance_id = 'grok'
on conflict (pricing_id) do nothing;
