-- MiniMax Hailuo-2.3 视频直连接入：平台 + 实例 + 模型目录 + 路由 + 能力 + 定价。
--
-- 本迁移**不写任何密钥**。API Key 属运营商配置，由 Admin 表单或 ProviderSeeder
-- 读环境变量后加密写入 ai_provider_credential.secret_ciphertext（AES-GCM）。
--
-- 上游形状以 2026-08 真机实测为准（https://api.minimax.chat）：
--   * 创建：POST v1/video_generation（model/prompt/first_frame_image）→ task_id
--   * 轮询：GET v1/query/video_generation?task_id=...，status 取
--           Preparing/Queueing/Processing/Success/Fail，成功后带 file_id
--   * 下载：file_id 换取 v1/files/retrieve 的预签名 download_url（无需鉴权头）
--   * 上述三步全部封装在 ai4j MinimaxVideoService（IVideoService 同形方言），
--     网关只按实例 id 路由，见 VideoGenerationAdapter#serviceFor
--   * 已知限制：duration/aspectRatio/resolution 参数不上传（Hailuo 基础 API 忽略）
--
-- 定价 0：当前走 Coding Plan 免费额度，防止积分预检拦截；接入正式计费后由 Admin 调整。

-- 1. 平台：MiniMax 自有协议（协议 check 只允许 provider_native 等 4 值）
insert into ai_platform (platform_code, display_name, protocol, enabled, created_at, updated_at)
values ('minimax', 'MiniMax', 'provider_native', true, now(), now())
on conflict (platform_code) do nothing;

-- 2. 提供商实例（base_url 与 ai4j MinimaxConfig 默认 videoApiHost 一致，
--    预签名 download_url 也基于该 host 拼接，勿改成别的域）
insert into ai_provider_instance (id, platform_id, display_name, base_url, enabled, sort_order, created_at, updated_at)
select 'minimax-video', p.id, 'MiniMax Hailuo 视频', 'https://api.minimax.chat', true, 20, now(), now()
from ai_platform p
where p.platform_code = 'minimax'
on conflict (id) do nothing;

-- 3. 模型目录
insert into ai_model_catalog
    (id, modality, provider_instance_id, protocol, display_name, context_window_tokens,
     supports_vision, supports_tools, enabled, credit_cost, min_model_tier, metadata_json)
values ('minimax-hailuo-2.3', 'video', 'minimax-video', 'provider_native', 'MiniMax Hailuo 2.3 视频',
        null, false, false, true, 0, 'free',
        '{"via":"ai4j-video","platform":"minimax","upstreamModel":"MiniMax-Hailuo-2.3","supportsFirstFrame":true,"supportsStream":false}'::jsonb)
on conflict (id) do nothing;

-- 4. 路由：模型 × 模态 × 操作 → 实例。credential_id 留空表示用实例默认凭证
--    （ProviderSeeder 从 ZY_MINIMAX_VIDEO_API_KEY 写入 purpose='general' 的凭证）。
insert into ai_model_route
    (route_id, model_id, provider_instance_id, credential_id, modality, operation,
     priority, enabled, created_at, updated_at)
select left('route_' || md5('minimax-hailuo-2.3:minimax-video:generate'), 64),
       'minimax-hailuo-2.3', 'minimax-video', null, 'video', 'generate', 0, true, now(), now()
on conflict (model_id, modality, operation, provider_instance_id, coalesce(credential_id, ''))
    do nothing;

-- 5. 能力：文生视频 + 首帧图生视频（与 grok-imagine-video 同形）
insert into ai_model_capability
    (capability_id, model_id, operation, reference_slot, generation_type, created_at, updated_at)
values
(left('cap_' || md5('minimax-hailuo-2.3:generate:text:text-to-video'), 64),
 'minimax-hailuo-2.3', 'generate', 'text', 'text-to-video', now(), now()),
(left('cap_' || md5('minimax-hailuo-2.3:generate:first-frame:first-frame'), 64),
 'minimax-hailuo-2.3', 'generate', 'first-frame', 'first-frame', now(), now())
on conflict (model_id, operation, coalesce(reference_slot, ''), coalesce(generation_type, ''))
    do nothing;

-- 6. 定价：0 积分（Coding Plan 免费额度期）
insert into ai_model_pricing
    (pricing_id, model_id, operation, credits, effective_from, created_at, updated_at)
select left('price_' || md5('minimax-hailuo-2.3:generate:minimax-seed'), 64),
       'minimax-hailuo-2.3', 'generate', 0, now(), now(), now()
on conflict (pricing_id) do nothing;
