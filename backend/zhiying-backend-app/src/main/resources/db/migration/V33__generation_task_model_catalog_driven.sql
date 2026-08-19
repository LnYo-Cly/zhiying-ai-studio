-- 视频任务不再把上游锁死在 seedance / kling。
--
-- V1 的 model CHECK 是 M1 脚手架时期的约束；现在上游按 ai_model_catalog +
-- ai_model_route 选路（官方订阅可多家并存），模型 id 直接是目录 id，
-- 例如 grok-imagine-video。校验改由用例层查「已启用的 video 模型」完成，
-- 数据库只保留非空与长度约束。
--
-- 目录 id 可能长于 32 字符（grok-imagine-video 已 18 字符，后续厂商更长），
-- 因此同时放宽列宽。

alter table generation_task drop constraint if exists generation_task_model_check;

alter table generation_task alter column model type varchar(128);

alter table generation_task
    add constraint generation_task_model_not_blank check (btrim(model) <> '');
