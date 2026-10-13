-- W3a 双层资产模型:library_object 内容寻址对象 + library_asset_file 引用行。
-- 物理对象全局唯一(sha256 主键),资产文件行是它的 per-asset 引用。

create table library_object (
    content_hash varchar(64) primary key,
    storage_uri varchar(512) not null,
    size_bytes bigint not null default 0,
    content_type varchar(160),
    status varchar(16) not null default 'ready',
    created_at timestamptz not null,
    constraint library_object_status_check check (status in ('pending', 'ready', 'deleting'))
);

-- 引用行挂到对象上。删除资产时按 object_hash 数活引用,归零才物理删。
alter table library_asset_file
    add column if not exists object_hash varchar(64)
    references library_object (content_hash) on delete restrict;

-- 既有文件行回填:每个 checksum_sha256 建一条对象行(取最早 storage_uri),
-- 引用行回指。非法 hash 的历史行保持 object_hash 为 null,按独占对象对待。
insert into library_object (content_hash, storage_uri, size_bytes, content_type, status, created_at)
select distinct on (f.checksum_sha256)
       f.checksum_sha256, f.storage_uri, f.size_bytes, f.content_type, 'ready', f.created_at
from library_asset_file f
where f.checksum_sha256 ~ '^[0-9a-f]{64}$'
order by f.checksum_sha256, f.created_at asc
on conflict (content_hash) do nothing;

update library_asset_file f
set object_hash = f.checksum_sha256
where f.object_hash is null
  and f.checksum_sha256 ~ '^[0-9a-f]{64}$'
  and exists (select 1 from library_object o where o.content_hash = f.checksum_sha256);

create index if not exists library_asset_file_object_idx
    on library_asset_file (object_hash)
    where object_hash is not null;

-- 引用计数热路径:按对象数「资产未软删」的引用行。
create index if not exists library_asset_file_refcount_idx
    on library_asset_file (object_hash, asset_id)
    where object_hash is not null;
