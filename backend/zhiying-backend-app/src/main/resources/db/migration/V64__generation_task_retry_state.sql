-- W4c 有界重试状态:可重试的 poll/被拒 submit 失败按任务累计尝试次数并落下一次可执行时间。
-- 次数与期限都在行上,rescan/重启/多实例读取同一上界;耗尽判定在失败当时完成,
-- 之后修改配置不会重判历史终态(终态行吸收,耗尽原因稳定记录在 error_payload)。

alter table generation_task
    add column if not exists attempt_count int not null default 0,
    add column if not exists next_attempt_at timestamptz;
