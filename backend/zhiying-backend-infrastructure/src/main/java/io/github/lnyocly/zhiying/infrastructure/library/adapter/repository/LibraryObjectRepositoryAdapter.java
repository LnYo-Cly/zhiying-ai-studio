package io.github.lnyocly.zhiying.infrastructure.library.adapter.repository;

import io.github.lnyocly.zhiying.domain.library.adapter.repository.LibraryObjectRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.LibraryObjectEntity;
import io.github.lnyocly.zhiying.infrastructure.library.dao.IAssetFileDao;
import io.github.lnyocly.zhiying.infrastructure.library.dao.ILibraryObjectDao;
import io.github.lnyocly.zhiying.infrastructure.library.dao.po.LibraryObjectPO;
import org.springframework.stereotype.Repository;

@Repository
public class LibraryObjectRepositoryAdapter implements LibraryObjectRepository {

    private final ILibraryObjectDao objects;
    private final IAssetFileDao files;

    public LibraryObjectRepositoryAdapter(ILibraryObjectDao objects, IAssetFileDao files) {
        this.objects = objects;
        this.files = files;
    }

    @Override
    public LibraryObjectEntity findByHash(String contentHash) {
        return toEntity(objects.findByHash(contentHash));
    }

    @Override
    public LibraryObjectEntity upsertEnsureReady(LibraryObjectEntity object) {
        objects.upsertEnsureReady(toPO(object));
        return toEntity(objects.findByHash(object.getContentHash()));
    }

    @Override
    public LibraryObjectEntity lockByHash(String contentHash) {
        return toEntity(objects.lockByHash(contentHash));
    }

    @Override
    public long countLiveReferences(String contentHash) {
        return files.countLiveReferences(contentHash);
    }

    @Override
    public int markDeleting(String contentHash) {
        return objects.markDeleting(contentHash);
    }

    @Override
    public int deleteByHashAndUri(String contentHash, String storageUri) {
        return objects.deleteByHashAndUri(contentHash, storageUri);
    }

    private LibraryObjectEntity toEntity(LibraryObjectPO po) {
        if (po == null) {
            return null;
        }
        return new LibraryObjectEntity(
                po.getContentHash(), po.getStorageUri(), po.getSizeBytes(),
                po.getContentType(), po.getStatus(), po.getCreatedAt());
    }

    private LibraryObjectPO toPO(LibraryObjectEntity entity) {
        return new LibraryObjectPO(
                entity.getContentHash(), entity.getStorageUri(), entity.getSizeBytes(),
                entity.getContentType(), entity.getStatus(), entity.getCreatedAt());
    }
}
