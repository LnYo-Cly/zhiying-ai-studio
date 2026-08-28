-- V47: 撤销 unorouter 免费生图渠道（用户决策：不采用）。
-- 反推提示词不走 catalog（ReversePromptCase 直读 env），不受影响。
-- 模型删除级联清 route/capability/pricing；实例删除级联清 credential。
delete from ai_model_catalog where provider_instance_id = 'unorouter-image';
delete from ai_provider_instance where id = 'unorouter-image';
