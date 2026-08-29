-- V46: unorouter 免费模型接入（https://api.unorouter.com，OpenAI 兼容）
--   生图（images API，实测 b64_json/url 两种返回都通）：lucid / agnes / gpt-image-2 / glm-image / sdxl-lightning
--   多模态理解（chat vision，反推提示词用）：qwen-3.8-27b / gemini-3.6-flash（含视频理解）
-- 定价 0（免费模型）；unorouter-image 走 ai4j 标准 openai images 方言（与 happyapi-image 同构，b64 回落已支持）。

-- 平台复用 openai。

-- 实例
insert into ai_provider_instance (id, platform_id, display_name, base_url, enabled, sort_order, created_at, updated_at)
select 'unorouter-image', p.id, 'UnoRouter 免费', 'https://api.unorouter.com', true, 30, now(), now()
from ai_platform p where p.platform_code = 'openai'
on conflict (id) do nothing;

-- 模型目录：生图 5 个 + 多模态理解 2 个（chat vision 供反推提示词）
insert into ai_model_catalog
    (id, modality, provider_instance_id, protocol, display_name, context_window_tokens,
     supports_vision, supports_tools, enabled, credit_cost, min_model_tier, metadata_json)
values
('lucid-origin:free', 'image', 'unorouter-image', 'provider_native', 'Lucid Origin (免费)', null, false, false, true, 0, 'free',
 '{"via":"ai4j-image","returnsB64":true,"supportsStream":false}'::jsonb),
('agnes-image-2.0-flash:free', 'image', 'unorouter-image', 'provider_native', 'Agnes Image 2.0 Flash (免费)', null, false, false, true, 0, 'free',
 '{"via":"ai4j-image","returnsB64":true,"supportsStream":false}'::jsonb),
('gpt-image-2:free', 'image', 'unorouter-image', 'provider_native', 'GPT Image 2 (免费)', null, false, false, true, 0, 'free',
 '{"via":"ai4j-image","returnsB64":true,"supportsStream":false}'::jsonb),
('glm-image-1:free', 'image', 'unorouter-image', 'provider_native', 'GLM Image 1 (免费)', null, false, false, true, 0, 'free',
 '{"via":"ai4j-image","returnsB64":true,"supportsStream":false}'::jsonb),
('sdxl-lightning:free', 'image', 'unorouter-image', 'provider_native', 'SDXL Lightning (免费)', null, false, false, true, 0, 'free',
 '{"via":"ai4j-image","returnsB64":true,"supportsStream":false}'::jsonb),
('qwen-3.8-27b:free', 'chat', 'unorouter-image', 'openai_chat_completions', 'Qwen 3.8 27B 视觉 (免费)', null, true, false, true, 0, 'free',
 '{"via":"ai4j-chat","multimodal":true,"supportsVideo":true}'::jsonb),
('gemini-3.6-flash:free', 'chat', 'unorouter-image', 'openai_chat_completions', 'Gemini 3.6 Flash (免费)', null, true, false, true, 0, 'free',
 '{"via":"ai4j-chat","multimodal":true,"supportsVideo":true}'::jsonb)
on conflict (id) do nothing;

-- 路由
insert into ai_model_route (route_id, model_id, provider_instance_id, credential_id, modality, operation, priority, enabled, created_at, updated_at)
select left('route_' || md5(m.id || ':unorouter-image:' || case when m.modality = 'chat' then 'text' else m.modality end), 64),
       m.id, 'unorouter-image', null,
       case when m.modality = 'chat' then 'text' else m.modality end, 'generate',
       0, true, now(), now()
from ai_model_catalog m
where m.provider_instance_id = 'unorouter-image'
on conflict (model_id, modality, operation, provider_instance_id, coalesce(credential_id, '')) do nothing;

-- 能力（生图：文生图 + 参考图改图走 happyapi-image 同款 capability 形态）
insert into ai_model_capability (capability_id, model_id, operation, reference_slot, generation_type, enabled, created_at, updated_at)
select left('cap_' || md5(m.id || ':generate:' || gt.type), 64), m.id, 'generate', 'text', gt.type, true, now(), now()
from ai_model_catalog m
cross join lateral (values ('text-to-image'), ('image-edit')) as gt(type)
where m.provider_instance_id = 'unorouter-image' and m.modality = 'image'
on conflict (capability_id) do nothing;

-- 定价 0
insert into ai_model_pricing (pricing_id, model_id, operation, credits, effective_from, created_at, updated_at)
select left('price_' || md5(m.id || ':generate'), 64), m.id, 'generate', 0, now(), now(), now()
from ai_model_catalog m
where m.provider_instance_id = 'unorouter-image'
on conflict (pricing_id) do nothing;
