package io.github.lnyocly.zhiying.infrastructure.library.adapter.repository;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetTranscriptRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetTranscriptEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.TranscriptSegment;
import io.github.lnyocly.zhiying.infrastructure.library.dao.IAssetTranscriptDao;
import io.github.lnyocly.zhiying.infrastructure.library.dao.po.AssetTranscriptPO;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class AssetTranscriptRepositoryAdapter implements AssetTranscriptRepository {

    private static final TypeReference<List<TranscriptSegment>> SEGMENT_LIST = new TypeReference<>() {
    };

    private final IAssetTranscriptDao dao;
    private final ObjectMapper objectMapper;

    public AssetTranscriptRepositoryAdapter(IAssetTranscriptDao dao, ObjectMapper objectMapper) {
        this.dao = dao;
        this.objectMapper = objectMapper;
    }

    @Override
    public AssetTranscriptEntity findByAsset(String assetId) {
        AssetTranscriptPO po = dao.findByAsset(assetId);
        return po == null ? null : toEntity(po);
    }

    @Override
    public void upsert(AssetTranscriptEntity transcript) {
        dao.upsert(toPO(transcript));
    }

    @Override
    public int deleteByAsset(String assetId) {
        return dao.deleteByAsset(assetId);
    }

    private AssetTranscriptEntity toEntity(AssetTranscriptPO po) {
        return new AssetTranscriptEntity(
                po.getAssetId(),
                po.getModel(),
                po.getLanguage(),
                po.getDuration() == null ? 0 : po.getDuration(),
                parseSegments(po.getSegments()),
                po.getCreatedAt(),
                po.getUpdatedAt());
    }

    private AssetTranscriptPO toPO(AssetTranscriptEntity entity) {
        AssetTranscriptPO po = new AssetTranscriptPO();
        po.setAssetId(entity.assetId());
        po.setModel(entity.model());
        po.setLanguage(entity.language());
        po.setDuration(entity.duration());
        po.setSegments(writeSegments(entity.segments()));
        po.setCreatedAt(entity.createdAt());
        po.setUpdatedAt(entity.updatedAt());
        return po;
    }

    private List<TranscriptSegment> parseSegments(String segments) {
        try {
            List<TranscriptSegment> parsed = objectMapper.readValue(
                    segments == null ? "[]" : segments, SEGMENT_LIST);
            return parsed == null ? List.of() : parsed;
        } catch (Exception exception) {
            throw new IllegalStateException("转写段数据损坏", exception);
        }
    }

    private String writeSegments(List<TranscriptSegment> segments) {
        try {
            return objectMapper.writeValueAsString(segments == null ? List.of() : segments);
        } catch (Exception exception) {
            throw new IllegalStateException("无法序列化转写段", exception);
        }
    }
}
