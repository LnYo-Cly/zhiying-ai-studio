-- 对象行回收与引用行所有权对齐。
--
-- V62 把 library_asset_file.object_hash 建成 on delete restrict,但资产删除是软删
-- (library_asset.deleted_at),引用行仍在;而 AssetCaseImpl.releaseObjectReferences 在
-- 「活引用归零」后要删 library_object 行。restrict 使该删除永远失败,删除资产接口抛
-- DataIntegrityViolationException(500),且 storage.delete 已先执行——物理对象没了、
-- 行卡在 status='deleting'。既有测试 AssetObjectModelTest 用无 FK 的 fake,所以一直绿。
--
-- 引用行本就归对象所有(与 library_asset_file.asset_id → library_asset 的 cascade 同型):
-- 归零判据保证此刻所有引用行都属于已软删资产,随对象行一并清理是正确语义,也让 restrict
-- 不再与归零物理删的既定行为冲突。
alter table library_asset_file
    drop constraint if exists library_asset_file_object_hash_fkey;

alter table library_asset_file
    add constraint library_asset_file_object_hash_fkey
    foreign key (object_hash) references library_object (content_hash) on delete cascade;
