-- V50: Agnes AI 第一方接入（https://apihub.agnes-ai.com，OpenAI 兼容 + 私有 agnesapi 轮询）
--   视频 agnes-video-2.5-flash：create POST v1/videos（mode=text|keyframe|reference），
--     poll GET agnesapi?video_id=<id>&model_name=<model>（keyframe/reference 必须带 model_name），
--     成片地址在 metadata.url；Flash 限定 size=720P、images≤5、audios≤3、不支持 videos。
--   生图 agnes-image-2.5-flash：POST v1/images/generations；size 为 1K-4K 档位 + ratio，
--     response_format 与参考图 image 走 extra_body 嵌套（不允许顶层 response_format）。
--   文本 agnes-2.5-flash：openai_chat_completions（上游另支持 /v1/responses、/v1/messages，
--     ai4j 已具备，目录先只登记 chat 协议）。
-- 三个模型当前限时免费（$0），定价 0；促销结束由 Admin 调整，不视为永久免费。

-- 平台复用 openai（Bearer 鉴权 + OpenAI 兼容端点，视频轮询方言在 ai4j 侧处理）。

insert into ai_provider_instance (id, platform_id, display_name, base_url, enabled, sort_order, created_at, updated_at)
select 'agnes', p.id, 'Agnes AI', 'https://apihub.agnes-ai.com', true, 22, now(), now()
from ai_platform p where p.platform_code = 'openai'
on conflict (id) do nothing;

-- 模型目录
insert into ai_model_catalog
    (id, modality, provider_instance_id, protocol, display_name, context_window_tokens,
     supports_vision, supports_tools, enabled, credit_cost, min_model_tier, metadata_json)
values
('agnes-video-2.5-flash', 'video', 'agnes', 'provider_native', 'Agnes Video 2.5 Flash (免费)', null, false, false, true, 0, 'free',
 '{"via":"ai4j-video","dialect":"agnes","upstreamModel":"agnes-video-2.5-flash","pollPath":"agnesapi","supportsFirstFrame":true,"supportsLastFrame":true,"supportsReferenceImage":true,"supportsReferenceAudio":true,"sizeTier":"720P","maxReferenceImages":5,"maxReferenceAudios":3,"supportsStream":false}'::jsonb),
('agnes-image-2.5-flash', 'image', 'agnes', 'provider_native', 'Agnes Image 2.5 Flash (免费)', null, false, false, true, 0, 'free',
 '{"via":"ai4j-image","dialect":"agnes","sizeTiers":["1K","2K","3K","4K"],"ratios":["1:1","3:4","4:3","16:9","9:16","2:3","3:2","21:9"],"extraBodyResponseFormat":true,"supportsImg2img":true,"supportsMultiImage":true}'::jsonb),
('agnes-2.5-flash', 'chat', 'agnes', 'openai_chat_completions', 'Agnes 2.5 Flash (免费)', null, true, true, true, 0, 'free',
 '{"via":"ai4j-chat","multimodal":true,"supportsResponsesEndpoint":true,"supportsMessagesEndpoint":true,"supportsStream":true}'::jsonb)
on conflict (id) do nothing;

-- 路由（chat 模态路由到 text，与 V46 一致）
insert into ai_model_route (route_id, model_id, provider_instance_id, credential_id, modality, operation, priority, enabled, created_at, updated_at)
select left('route_' || md5(m.id || ':agnes:' || case when m.modality = 'chat' then 'text' else m.modality end), 64),
       m.id, 'agnes', null,
       case when m.modality = 'chat' then 'text' else m.modality end, 'generate',
       0, true, now(), now()
from ai_model_catalog m
where m.provider_instance_id = 'agnes'
on conflict (model_id, modality, operation, provider_instance_id, coalesce(credential_id, '')) do nothing;

-- 能力（视频：文生视频/首帧/首尾帧/多参考；生图：文生图 + 图编辑/多图合成）
insert into ai_model_capability (capability_id, model_id, operation, reference_slot, generation_type, enabled, created_at, updated_at)
select left('cap_' || md5(m.id || ':generate:' || gt.type), 64), m.id, 'generate', 'text', gt.type, true, now(), now()
from ai_model_catalog m
cross join lateral (values ('text-to-video'), ('first-frame'), ('first-last-frame'), ('multi-reference')) as gt(type)
where m.provider_instance_id = 'agnes' and m.modality = 'video'
on conflict (capability_id) do nothing;

insert into ai_model_capability (capability_id, model_id, operation, reference_slot, generation_type, enabled, created_at, updated_at)
select left('cap_' || md5(m.id || ':generate:' || gt.type), 64), m.id, 'generate', 'text', gt.type, true, now(), now()
from ai_model_catalog m
cross join lateral (values ('text-to-image'), ('image-edit')) as gt(type)
where m.provider_instance_id = 'agnes' and m.modality = 'image'
on conflict (capability_id) do nothing;

-- 定价 0（限时免费期）
insert into ai_model_pricing (pricing_id, model_id, operation, credits, effective_from, created_at, updated_at)
select left('price_' || md5(m.id || ':generate'), 64), m.id, 'generate', 0, now(), now(), now()
from ai_model_catalog m
where m.provider_instance_id = 'agnes'
on conflict (pricing_id) do nothing;
