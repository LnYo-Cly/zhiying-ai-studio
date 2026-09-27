-- V61: 音乐渠道独立身份 suno-music（task_bb3ad1d16ace1b7a0911f52678）
--
-- V60 停用 chatfire 后，SunoMusicPortAdapter 的 lookup("chatfire") 落 DISABLED、
-- env 兜底被阻断（ProviderResolver.Lookup 语义：仅 missing 允许 env 兜底），
-- music_task 音乐生成不可用。不能重开 chatfire 实例：VideoGenerationAdapter /
-- ImageGenerationAdapter.resolveEdit 同样 lookup("chatfire")，重开会复活旧
-- 视频/生图渠道，违反 agnes 唯一通用渠道裁决——故给音乐独立实例身份。
--
-- 音乐与 ASR 同属运营渠道而非用户选型（V57 模式）：只建平台+实例，不进
-- ai_model_catalog/route；凭据由 ProviderSeeder 读 ZY_GEN_CHATFIRE_* 加密写入
-- （上游仍是同一中转，运营配置零迁移）。

-- 1. 独立平台码即 BYOK 命名空间隔离：用户 openai BYOK 凭据只叠加 openai 平台
--    实例（agnes 等），不会误投到 suno-music 音乐调用。
insert into ai_platform (platform_code, display_name, protocol, enabled, created_at, updated_at)
values ('suno', 'Suno 音乐（中转）', 'provider_native', true, now(), now())
on conflict (platform_code) do nothing;

-- 2. 提供商实例：base_url 是非密钥运营配置（Admin 可改；
--    ProviderSeeder 种凭据时 ZY_GEN_CHATFIRE_BASE_URL 也可覆盖）。
insert into ai_provider_instance (id, platform_id, display_name, base_url, channel_name, enabled, sort_order, created_at, updated_at)
select 'suno-music', p.id, 'Suno 音乐渠道', 'https://api.chatfire.cn/',
       'suno-music', true, 24, now(), now()
from ai_platform p
where p.platform_code = 'suno'
on conflict (id) do nothing;
