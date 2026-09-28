-- V60: 渠道收口——agnes 为唯一外部生成渠道（task_a0c1103c9aeb6608fd63437e3c）。
--
-- 停用而非删除（可回滚，治理先例 V47 为删除、本轮用户裁决为停用）：
--   * ai_provider_instance / ai_model_catalog / ai_model_route / ai_provider_credential
--     四表中不属于 ('agnes','siliconflow-asr','local-tts') 的行 enabled=false。
--   * 保留启用面：agnes（视频/生图/文本三模型，V50）、siliconflow-asr（ASR 转写基建，
--     V57，不在 catalog/route）、local-tts（本地 ChatterBox TTS，V36）。
--   * listEnabled 只看 ai_model_catalog.enabled（不 join 实例），故 catalog 行必须
--     一并停用；listEnabledRoutePlatforms 只看 ai_model_route.enabled，route 同停。
--   * ai_model_catalog 无 updated_at 列（V7 建表即无），其余三表带 updated_at。
--
-- 预期效果：catalog listEnabled 剩 agnes-video-2.5-flash / agnes-image-2.5-flash /
--   agnes-2.5-flash / local-chatterbox；enabled route 只剩 agnes + local-tts 渠道；
--   BYOK listEnabledRoutePlatforms 随 route 收窄。
--
-- 停用面含 grok / minimax-video / notoken-seedance 及 seeder/Admin 种过的
--   minimax / glm / openai / chatfire / happyapi / happyapi-image 等全部旧渠道；
--   ProviderSeeder 同步收窄（不再 ensure 停用渠道、不再空表播种旧渠道集合），
--   防止重启时被 env 里的旧 key 复活。

update ai_provider_instance
   set enabled = false, updated_at = now()
 where id not in ('agnes', 'siliconflow-asr', 'local-tts');

update ai_model_catalog
   set enabled = false
 where provider_instance_id not in ('agnes', 'siliconflow-asr', 'local-tts');

update ai_model_route
   set enabled = false, updated_at = now()
 where provider_instance_id not in ('agnes', 'siliconflow-asr', 'local-tts');

update ai_provider_credential
   set enabled = false, updated_at = now()
 where provider_instance_id not in ('agnes', 'siliconflow-asr', 'local-tts');
