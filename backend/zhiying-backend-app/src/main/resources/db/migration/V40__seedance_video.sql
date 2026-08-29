-- Seedance 2.0 mini 视频接入（notoken.pro 网关，Volcengine 协议）
-- 定价 0（测试期防积分拦截，正式接入后由 Admin 调整）
insert into ai_model_catalog
    (id, modality, provider_instance_id, protocol, display_name, context_window_tokens,
     supports_vision, supports_tools, enabled, credit_cost, min_model_tier, metadata_json)
values ('seedance-2.0-mini', 'video', 'notoken-seedance', 'provider_native', 'Seedance 2.0 Mini 视频',
        null, false, false, true, 0, 'free',
        '{"via":"ai4j-video","platform":"doubao","upstreamModel":"seedance-2.0-mini","supportsFirstFrame":true,"supportsLastFrame":true,"supportsReferenceImage":true,"supportsGenerateAudio":true,"supportsStream":false}'::jsonb)
on conflict (id) do nothing;

-- 平台（V39 只有 openai/glm/minimax，doubao 需新建）
insert into ai_platform (platform_code, display_name, protocol, enabled, created_at, updated_at)
values ('doubao', '火山引擎/Seedance', 'provider_native', true, now(), now())
on conflict (platform_code) do nothing;

-- 实例（base_url = notoken.pro 网关）
insert into ai_provider_instance (id, platform_id, display_name, base_url, enabled, sort_order, created_at, updated_at)
select 'notoken-seedance', p.id, 'Seedance (notoken)', 'https://notoken.pro', true, 21, now(), now()
from ai_platform p where p.platform_code = 'doubao'
on conflict (id) do nothing;

-- 路由
insert into ai_model_route (route_id, model_id, provider_instance_id, credential_id, modality, operation, priority, enabled, created_at, updated_at)
select left('route_' || md5('seedance-2.0-mini:notoken-seedance:generate'), 64),
       'seedance-2.0-mini', 'notoken-seedance', null, 'video', 'generate', 0, true, now(), now()
on conflict (model_id, modality, operation, provider_instance_id, coalesce(credential_id, '')) do nothing;

-- 能力
insert into ai_model_capability (capability_id, model_id, operation, reference_slot, generation_type, enabled, created_at, updated_at)
select left('cap_' || md5('seedance-2.0-mini:generate:' || gt.type || ':' || gt.type), 64), 'seedance-2.0-mini', 'generate', 'text', gt.type, true, now(), now()
from (values ('text-to-video'), ('first-frame'), ('first-last-frame'), ('multi-reference')) as gt(type)
on conflict (capability_id) do nothing;

-- 定价 0
insert into ai_model_pricing (pricing_id, model_id, operation, credits, effective_from, created_at, updated_at)
select left('price_' || md5('seedance-2.0-mini:generate'), 64), 'seedance-2.0-mini', 'generate', 0, now(), now(), now()
on conflict (pricing_id) do nothing;
