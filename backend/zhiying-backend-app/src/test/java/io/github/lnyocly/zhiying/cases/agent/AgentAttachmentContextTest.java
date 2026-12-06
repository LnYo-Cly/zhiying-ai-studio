package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.SendMessageRequestDTO;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Y3-1 附件图片：图片资产在模型支持视觉时以 data URI 内联为多模态输入；不支持视觉或
 * 非图片时保持原来的「资产 id=…」文本描述，不报错。
 */
class AgentAttachmentContextTest {

    private static final byte[] PNG_BYTES = {1, 2, 3};

    private static SendMessageRequestDTO assetRequest(String assetId) {
        return new SendMessageRequestDTO("这张图怎么样", List.of(
                new SendMessageRequestDTO.Attachment("asset", assetId, null)), "req_1", List.of(), null, null);
    }

    private AgentAttachmentContext context(boolean supportsVision, String assetType,
                                           String contentType, boolean readFails) {
        Map<String, AssetEntity> rows = new HashMap<>();
        AssetEntity asset = new AssetEntity();
        asset.setId("a1");
        asset.setOwnerUserId("u1");
        asset.setType(assetType);
        asset.setStorageUri("storage/a1");
        rows.put("a1", asset);
        StorageService storage = new FakeStorage(contentType, readFails);
        return new AgentAttachmentContext(storage, new FakeAssets(rows), new FakeCatalog(supportsVision));
    }

    @Test
    void imageAssetIsInlinedAsDataUriForVisionModel() {
        AgentAttachmentContext.Prepared prepared =
                context(true, "reference_image", "image/png", false).prepare(assetRequest("a1"), "u1", "chat-model");

        assertEquals(List.of("data:image/png;base64,AQID"), prepared.imageDataUris());
        assertTrue(prepared.promptText().contains("- 资产 id=a1"), prepared.promptText());
    }

    @Test
    void imageAssetFallsBackToTextWhenModelHasNoVision() {
        AgentAttachmentContext.Prepared prepared =
                context(false, "reference_image", "image/png", false).prepare(assetRequest("a1"), "u1", "chat-model");

        assertTrue(prepared.imageDataUris().isEmpty());
        assertTrue(prepared.promptText().contains("- 资产 id=a1"), prepared.promptText());
    }

    @Test
    void nonImageAssetIsNeverInlined() {
        AgentAttachmentContext.Prepared prepared =
                context(true, "audio", "audio/mpeg", false).prepare(assetRequest("a1"), "u1", "chat-model");

        assertTrue(prepared.imageDataUris().isEmpty());
        assertTrue(prepared.promptText().contains("- 资产 id=a1"), prepared.promptText());
    }

    @Test
    void unreadableAssetKeepsTextOnlyWithoutFailingTheTurn() {
        AgentAttachmentContext.Prepared prepared =
                context(true, "reference_image", "image/png", true).prepare(assetRequest("a1"), "u1", "chat-model");

        assertTrue(prepared.imageDataUris().isEmpty());
        assertTrue(prepared.promptText().contains("- 资产 id=a1"), prepared.promptText());
    }

    @Test
    void nodeAttachmentTextIsUnchanged() {
        SendMessageRequestDTO request = new SendMessageRequestDTO("继续", List.of(
                new SendMessageRequestDTO.Attachment("node", null, "n1")), "req_1", List.of(),
                Map.of("nodes", List.of(Map.of("id", "n1", "title", "第一幕"))), null);
        AgentAttachmentContext.Prepared prepared =
                context(true, "reference_image", "image/png", false).prepare(request, "u1", "chat-model");

        assertTrue(prepared.imageDataUris().isEmpty());
        assertTrue(prepared.promptText().contains("画布节点「第一幕」"), prepared.promptText());
    }

    @Test
    void nullTextAndNullAttachmentEntriesDoNotLeakLiteralNullOrThrow() {
        List<SendMessageRequestDTO.Attachment> attachments = new java.util.ArrayList<>();
        attachments.add(null);
        attachments.add(new SendMessageRequestDTO.Attachment("asset", "a1", null));
        SendMessageRequestDTO request = new SendMessageRequestDTO(null, attachments, "req_2", List.of(), null, null);

        AgentAttachmentContext.Prepared prepared =
                context(true, "reference_image", "image/png", false).prepare(request, "u1", "chat-model");

        assertTrue(!prepared.promptText().startsWith("null"), "attachment-only prompt must not start with literal null: " + prepared.promptText());
        assertTrue(prepared.promptText().contains("- 资产 id=a1"), prepared.promptText());
        assertEquals(List.of("data:image/png;base64,AQID"), prepared.imageDataUris());
    }

    private static final class FakeStorage implements StorageService {
        private final String contentType;
        private final boolean readFails;

        private FakeStorage(String contentType, boolean readFails) {
            this.contentType = contentType;
            this.readFails = readFails;
        }

        @Override
        public StoredFile store(String projectId, String assetId, String kind, UploadFile file) {
            throw new UnsupportedOperationException();
        }

        @Override
        public StoredFile storeFromUrl(String projectId, String kind, String sourceUrl) {
            throw new UnsupportedOperationException();
        }

        @Override
        public StoredFile storeFromBase64(String projectId, String kind, String base64Data, String contentType) {
            throw new UnsupportedOperationException();
        }

        @Override
        public StoredContent read(String storageUri) {
            if (readFails) throw new IllegalStateException("storage down");
            return new StoredContent(PNG_BYTES, contentType);
        }

        @Override
        public boolean exists(String storageUri) {
            return true;
        }

        @Override
        public void delete(String storageUri) {
            throw new UnsupportedOperationException();
        }

        @Override
        public String presignGetUrl(String storageUri, Duration ttl) {
            return null;
        }
    }

    private static final class FakeAssets implements AssetRepository {
        private final Map<String, AssetEntity> rows;

        private FakeAssets(Map<String, AssetEntity> rows) {
            this.rows = rows;
        }

        @Override
        public List<AssetEntity> listByProject(String projectId, String ownerUserId) {
            return List.of();
        }

        @Override
        public AssetEntity findOwned(String projectId, String assetId, String ownerUserId) {
            return rows.get(assetId);
        }

        @Override
        public AssetEntity findReadable(String assetId, String userId) {
            return rows.get(assetId);
        }

        @Override
        public int insert(AssetEntity asset) {
            return 0;
        }

        @Override
        public int updateOwned(AssetEntity asset) {
            return 0;
        }

        @Override
        public int softDeleteOwned(String projectId, String assetId, String ownerUserId,
                                   Instant deletedAt, Instant updatedAt) {
            return 0;
        }
    }

    private static final class FakeCatalog implements ModelCatalogRepository {
        private final boolean supportsVision;

        private FakeCatalog(boolean supportsVision) {
            this.supportsVision = supportsVision;
        }

        @Override
        public List<Map<String, Object>> listEnabled(String modality) {
            return List.of();
        }

        @Override
        public Map<String, Object> findById(String id) {
            return Map.of("id", id, "supportsVision", supportsVision);
        }
    }
}
