-- 本地 TTS 渠道免费：local-chatterbox 跑在用户自己的机器上，收积分不合理
-- （V36 定价 5 → 0；chatfire 侧克隆/BGM 定价不动，仍计费）。
update ai_model_catalog set credit_cost = 0 where id = 'local-chatterbox' and modality = 'audio';
