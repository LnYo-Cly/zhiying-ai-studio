-- V55: provider_call_log.owner —— BYOK 凭据归属记账（platform | user:<userId>）。
-- 历史行按平台凭据回填（V34 建表时所有调用均为平台渠道）。

alter table provider_call_log
    add column if not exists owner varchar(80) not null default 'platform';

comment on column provider_call_log.owner is '凭据归属：platform=平台实例凭据；user:<userId>=BYOK 用户密钥';
