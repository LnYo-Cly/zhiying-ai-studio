-- W4b 产物复用:同 project+user 下指纹命中既有成功产物时直接返回,不再入队、不调 provider。
-- 指纹只收生成调用真正消费的输入(模型/适配器翻译语义/提示词/产出参数/输入引用),
-- 计算见 GenerationReuseFingerprint;列可空,历史行没有指纹只影响复用命中,不影响读写。

alter table generation_task
    add column if not exists reuse_fingerprint varchar(64);

-- 复用查询:同 project+user 内按指纹取最近的 succeeded 行(部分索引只收可复用行)。
create index if not exists generation_task_reuse_idx
    on generation_task (project_id, owner_user_id, reuse_fingerprint, created_at desc)
    where status = 'succeeded' and reuse_fingerprint is not null;
