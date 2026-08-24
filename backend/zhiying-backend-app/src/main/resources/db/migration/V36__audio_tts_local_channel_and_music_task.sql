-- 音频三能力（合成/克隆/BGM）接入：
--   1. 本地 TTS 渠道 seed（ChatterBox 类 OpenAI 兼容 /v1/audio/speech，127.0.0.1:8879）
--   2. chatfire 侧克隆/BGM 模型目录预置（enabled=false，运营配渠道后启用；不 seed 渠道密钥）
--   3. music_task 表（BGM 异步任务，film_compile_task 同款模式）

-- 1. 本地 TTS 渠道实例（复用 openai 平台）
insert into ai_provider_instance (id, platform_id, display_name, base_url, enabled, sort_order, created_at, updated_at)
select 'local-tts', p.id, '本地 TTS（ChatterBox）', 'http://127.0.0.1:8879/', true, 90, now(), now()
from ai_platform p
where p.platform_code = 'openai'
on conflict (id) do nothing;

-- 占位密钥 'local'（本地网关不校验）。密文用开发态 master key 兜底值加密；
-- 部署若配置了 ZY_PROVIDER_MASTER_KEY，需在 Admin 重录一次即可。
insert into ai_provider_credential
    (credential_id, provider_instance_id, credential_name, purpose, secret_ciphertext,
     enabled, sort_order, created_at, updated_at)
values (left('cred_' || md5('local-tts:default'), 64), 'local-tts', 'default', 'audio',
        'dv1jYbKR50oHsloJkc7y7dRy83iMdJULlr98YHJYhfHg', true, 0, now(), now())
on conflict (credential_id) do nothing;

-- 2. 模型目录：local-chatterbox 可用；chatfire 侧克隆/BGM 预置为 disabled
insert into ai_model_catalog
    (id, modality, provider_instance_id, protocol, display_name, context_window_tokens,
     supports_vision, supports_tools, enabled, credit_cost, min_model_tier, metadata_json)
values
('local-chatterbox', 'audio', 'local-tts', 'provider_native', '本地 TTS (ChatterBox)', null, false, false, true, 5, 'free',
 '{"via":"ai4j-audio","supportsVoiceClone":true,"responseFormat":"url"}'::jsonb),
('indextts-1.5', 'audio', 'chatfire', 'provider_native', 'IndexTTS 1.5 克隆', null, false, false, false, 5, 'basic',
 '{"via":"ai4j-audio","supportsVoiceClone":true,"responseFormat":"url","channel":"chatfire"}'::jsonb),
('suno-v4', 'audio', 'chatfire', 'provider_native', 'Suno BGM', null, false, false, false, 20, 'basic',
 '{"via":"ai4j-music","engine":"suno","channel":"chatfire"}'::jsonb)
on conflict (id) do nothing;

-- 3. 路由：audio 模态无其他渠道时兜底指向本地 TTS
insert into ai_model_route
    (route_id, model_id, provider_instance_id, credential_id, modality, operation,
     priority, enabled, created_at, updated_at)
select left('route_' || md5('local-chatterbox:local-tts:generate'), 64),
       'local-chatterbox', 'local-tts', null, 'audio', 'generate', 0, true, now(), now()
on conflict (model_id, modality, operation, provider_instance_id, coalesce(credential_id, ''))
    do nothing;

-- 4. 能力：文转语音 + 参考音频克隆
insert into ai_model_capability
    (capability_id, model_id, operation, reference_slot, generation_type, created_at, updated_at)
values
(left('cap_' || md5('local-chatterbox:generate:text:text-to-speech'), 64),
 'local-chatterbox', 'generate', 'text', 'text-to-speech', now(), now()),
(left('cap_' || md5('local-chatterbox:generate:audio:voice-clone'), 64),
 'local-chatterbox', 'generate', 'audio', 'voice-clone', now(), now())
on conflict (model_id, operation, coalesce(reference_slot, ''), coalesce(generation_type, ''))
    do nothing;

-- 5. 定价
insert into ai_model_pricing
    (pricing_id, model_id, operation, credits, effective_from, created_at, updated_at)
select left('price_' || md5('local-chatterbox:generate:audio-seed'), 64),
       'local-chatterbox', 'generate', 5, now(), now(), now()
on conflict (pricing_id) do nothing;

-- 6. BGM 异步任务表
create table music_task (
    id varchar(64) primary key,
    project_id varchar(64) not null,
    user_id varchar(64) not null,
    provider_task_id varchar(128),
    status varchar(16) not null default 'queued',
    error_code varchar(64),
    error_message text,
    result_audio_uri varchar(512),
    asset_id varchar(64),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint music_task_status_check check (status in ('queued', 'running', 'succeeded', 'failed'))
);

create index music_task_project_idx on music_task (project_id, created_at);
