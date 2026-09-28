package io.github.lnyocly.zhiying.domain.library.adapter.repository;

import io.github.lnyocly.zhiying.domain.library.model.entity.AssetTranscriptEntity;

public interface AssetTranscriptRepository {

    AssetTranscriptEntity findByAsset(String assetId);

    /** 整份覆盖：存在则更新 model/language/duration/segments/updated_at。 */
    void upsert(AssetTranscriptEntity transcript);

    int deleteByAsset(String assetId);
}
