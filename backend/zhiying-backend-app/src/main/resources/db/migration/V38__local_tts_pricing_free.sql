-- V37 只清了目录 credit_cost；quote 计价实际走 ai_model_pricing——补清，本地 TTS 真正 0 积分。
update ai_model_pricing set credits = 0 where model_id = 'local-chatterbox' and operation = 'generate';
