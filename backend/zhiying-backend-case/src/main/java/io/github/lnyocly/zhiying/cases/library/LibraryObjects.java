package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.LibraryObjectRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.LibraryObjectEntity;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;

/**
 * 内容寻址入库助手（upload 直传 / 音轨提取共用）。
 * 判重命中 ready 对象直接复用（零物理写）；未命中或对象已不可达则落盘。
 * ready 只是记账断言：复用前必须确认对象仍可读，否则给出「成功」但内容取回失败的假成功。
 */
public final class LibraryObjects {

    private LibraryObjects() {
    }

    public record StoredObject(LibraryObjectEntity object, StorageService.StoredFile stored) {
    }

    public static boolean isReusable(LibraryObjectRepository objects, StorageService storage, String contentHash) {
        LibraryObjectEntity object = objects.findByHash(contentHash);
        return isReusable(storage, object);
    }

    public static boolean isReusable(StorageService storage, LibraryObjectEntity object) {
        return object != null
                && LibraryObjectEntity.STATUS_READY.equals(object.getStatus())
                && storage.exists(object.getStorageUri());
    }

    public static StoredObject storeDeduped(
            LibraryObjectRepository objects,
            StorageService storage,
            String projectId,
            String assetId,
            String kind,
            byte[] bytes,
            String filename,
            String contentType) {
        String contentHash = sha256Hex(bytes);
        LibraryObjectEntity object = objects.findByHash(contentHash);
        if (isReusable(storage, object)) {
            return new StoredObject(object, new StorageService.StoredFile(
                    object.getStorageUri(), contentHash, object.getSizeBytes(), filename, contentType));
        }
        if (object != null && LibraryObjectEntity.STATUS_READY.equals(object.getStatus())) {
            // 行称 ready 但对象已缺失：必须先置 deleting，否则 upsertEnsureReady 会保留
            // 旧 storage_uri（“物理对象只有一个”），本次新写的地址会被丢弃、行仍指着死地址。
            objects.markDeleting(contentHash);
        }
        StorageService.StoredFile stored = storage.store(projectId, assetId, kind,
                new StorageService.UploadFile(bytes, filename, contentType));
        LibraryObjectEntity ready = objects.upsertEnsureReady(new LibraryObjectEntity(
                stored.checksumSha256(), stored.storageUri(), stored.sizeBytes(),
                stored.contentType(), LibraryObjectEntity.STATUS_READY, Instant.now()));
        return new StoredObject(ready, stored);
    }

    public static String sha256Hex(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 不可用", exception);
        }
    }
}
