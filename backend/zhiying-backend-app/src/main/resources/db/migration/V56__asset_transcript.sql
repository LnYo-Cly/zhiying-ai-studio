-- V56: 资产转写（P1 transcription 切片；契约 harness/standards/contracts/transcription-v1.md）
-- 一个资产一份转写：asset_id 主键；重复转写 = 整份覆盖（upsert 更新 model/segments/updated_at）。
-- segments 存供应商段级结构 [{id,start,end,text,speaker?}]，v1 粒度=段级（词级不可得）。
create table if not exists asset_transcript (
    asset_id varchar(40) primary key references library_asset(id) on delete cascade,
    model varchar(160) not null,
    language varchar(32) not null default '',
    duration double precision not null,
    segments jsonb not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
