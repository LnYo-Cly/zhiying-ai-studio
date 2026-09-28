-- V57: 硅基流动 ASR 渠道纳入 ai_provider 治理（task_032ee81c；契约 transcription-v1 §3）
-- 平台 + 实例由迁移登记；API Key 属运营商配置，不进迁移——ProviderSeeder 读
-- zhiying.asr.*（即 ZY_ASR_SILICONFLOW_* env / yml 覆盖）加密写入
-- ai_provider_credential（AES-GCM）。上游实测：OpenAI 兼容 /v1/audio/transcriptions，
-- verbose_json 回 duration + segments[{id,start,end,text,speaker}]。
-- 不建 ai_model_catalog/route：转写模型由 zhiying.asr.model 运营配置指定、非用户选型；
-- ai_model_route.operation 枚举（generate/translate/polish/rewrite）亦无 transcribe 语义，
-- 不硬造。第二家 ASR 供应商落地时再接路由维度。

-- 1. 平台：硅基流动是独立供应商（自有 key/计费），OpenAI 兼容协议。
--    独立 platform_code 同时是 BYOK 凭据命名空间：用户的 siliconflow key
--    只叠加硅基渠道，不会误投到其他 openai 系实例（grok/chatfire/agnes 等）。
insert into ai_platform (platform_code, display_name, protocol, enabled, created_at, updated_at)
values ('siliconflow', 'SiliconFlow 硅基流动', 'openai_chat_completions', true, now(), now())
on conflict (platform_code) do nothing;

-- 2. 提供商实例：base_url 是非密钥运营配置（Admin 可改；
--    ProviderSeeder 种凭据时 zhiying.asr.base-url 也可覆盖）。
insert into ai_provider_instance (id, platform_id, display_name, base_url, channel_name, enabled, sort_order, created_at, updated_at)
select 'siliconflow-asr', p.id, 'SiliconFlow ASR 转写', 'https://api.siliconflow.cn/v1',
       'siliconflow-asr', true, 23, now(), now()
from ai_platform p
where p.platform_code = 'siliconflow'
on conflict (id) do nothing;
