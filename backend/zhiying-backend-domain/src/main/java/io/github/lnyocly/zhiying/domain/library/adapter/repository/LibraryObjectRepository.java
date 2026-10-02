package io.github.lnyocly.zhiying.domain.library.adapter.repository;

import io.github.lnyocly.zhiying.domain.library.model.entity.LibraryObjectEntity;

public interface LibraryObjectRepository {

    LibraryObjectEntity findByHash(String contentHash);

    /**
     * 建/复活对象行并返回规范行:不存在则插入;已存在且 ready 则原样返回
     * (复用其 storage_uri);已存在但 deleting(并发删除中)则以本次写入的
     * storage_uri 复活为 ready。调用方统一使用返回行的 storage_uri 落引用。
     */
    LibraryObjectEntity upsertEnsureReady(LibraryObjectEntity object);

    /** 事务内行锁:并发删除按对象哈希串行化,与引用计数组成正确性对。 */
    default LibraryObjectEntity lockByHash(String contentHash) {
        return findByHash(contentHash);
    }

    /** 该对象的活引用数:引用行所属资产未软删即活。 */
    long countLiveReferences(String contentHash);

    /** 引用归零后在事务内标记 deleting,钉住行与 storage_uri 直到提交后清理。 */
    int markDeleting(String contentHash);

    /** 提交后条件删除:仅当行仍指向同一 storage_uri 才删(revive 竞态保护)。 */
    int deleteByHashAndUri(String contentHash, String storageUri);
}
