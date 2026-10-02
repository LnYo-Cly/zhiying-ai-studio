package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.domain.library.adapter.repository.LibraryObjectRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.LibraryObjectEntity;

import java.util.HashMap;
import java.util.Map;
import java.util.function.ToLongFunction;

/**
 * 测试用内存对象仓:实现 upsert 的 canonical-uri 语义与 deleting 复活规则。
 * 活引用计数由调用方注入(通常接到测试自己的 assets/files map 上)。
 */
public class FakeLibraryObjects implements LibraryObjectRepository {

    private final Map<String, LibraryObjectEntity> byHash = new HashMap<>();
    private final ToLongFunction<String> liveCounter;
    private int lockCount;

    public FakeLibraryObjects() {
        this(hash -> 0);
    }

    public FakeLibraryObjects(ToLongFunction<String> liveCounter) {
        this.liveCounter = liveCounter;
    }

    @Override
    public LibraryObjectEntity findByHash(String contentHash) {
        return byHash.get(contentHash);
    }

    @Override
    public LibraryObjectEntity upsertEnsureReady(LibraryObjectEntity object) {
        LibraryObjectEntity existing = byHash.get(object.getContentHash());
        if (existing == null) {
            byHash.put(object.getContentHash(), object);
            return object;
        }
        if (LibraryObjectEntity.STATUS_DELETING.equals(existing.getStatus())) {
            existing.setStorageUri(object.getStorageUri());
            existing.setSizeBytes(object.getSizeBytes());
            existing.setContentType(object.getContentType());
            existing.setStatus(LibraryObjectEntity.STATUS_READY);
        }
        return existing;
    }

    @Override
    public LibraryObjectEntity lockByHash(String contentHash) {
        lockCount++;
        return byHash.get(contentHash);
    }

    public int lockCount() {
        return lockCount;
    }

    @Override
    public long countLiveReferences(String contentHash) {
        return liveCounter.applyAsLong(contentHash);
    }

    @Override
    public int markDeleting(String contentHash) {
        LibraryObjectEntity object = byHash.get(contentHash);
        if (object == null || !LibraryObjectEntity.STATUS_READY.equals(object.getStatus())) {
            return 0;
        }
        object.setStatus(LibraryObjectEntity.STATUS_DELETING);
        return 1;
    }

    @Override
    public int deleteByHashAndUri(String contentHash, String storageUri) {
        LibraryObjectEntity object = byHash.get(contentHash);
        if (object == null || !storageUri.equals(object.getStorageUri())) {
            return 0;
        }
        byHash.remove(contentHash);
        return 1;
    }
}
