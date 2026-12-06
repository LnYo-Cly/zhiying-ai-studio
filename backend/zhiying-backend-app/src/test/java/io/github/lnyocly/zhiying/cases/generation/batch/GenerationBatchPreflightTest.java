package io.github.lnyocly.zhiying.cases.generation.batch;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.generation.GenerationBilling;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationBatchRequest;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class GenerationBatchPreflightTest {

    private static final String USER = "u_1";
    private static final String PROJECT = "prj_1";
    private static final String SCHEMA = """
            {"parameterSchema":{
              "aspectRatio":{"enum":["9:16","16:9"]},
              "durationSeconds":{"type":"integer","min":1,"max":15},
              "resolution":{"enum":["720p","1080p"]},
              "quality":{"enum":["standard","high"]},
              "count":{"type":"integer","min":1,"max":4}
            }}
            """;

    @Test
    void modalMismatchIsRejected() {
        Fixture f = fixture();
        when(f.catalog.findById("image-a")).thenReturn(model("image-a", "image"));
        when(f.catalog.findById("video-a")).thenReturn(model("video-a", "video"));

        List<String> errors = f.preflight.validate(USER, PROJECT, parse(item("image-a", "video", 1)));

        assertTrue(errors.stream().anyMatch(e -> e.contains("modal") || e.contains("模态")), errors.toString());
    }

    @Test
    void byokCredentialThatIsConfiguredButDisabledIsRejected() {
        Fixture f = fixture();
        when(f.catalog.findById("byok-video")).thenReturn(model("byok-video", "video"));
        when(f.catalog.enabledRoutePlatformCodes()).thenReturn(Map.of("byok-video", Set.of("openai")));
        when(f.credentials.configuredPlatformCodes(USER)).thenReturn(Set.of("openai"));
        when(f.credentials.enabledPlatformCodes(USER)).thenReturn(Set.of());

        List<String> errors = f.preflight.validate(USER, PROJECT, parse(item("byok-video", "video", 1)));

        assertTrue(errors.stream().anyMatch(e -> e.contains("credential") || e.contains("凭据")), errors.toString());
    }

    @Test
    void missingReferenceAssetIsRejectedBeforeTheWaitIsParked() {
        Fixture f = fixture();
        when(f.catalog.findById("video-a")).thenReturn(model("video-a", "video"));
        when(f.assets.findOwned(PROJECT, "missing", USER)).thenReturn(null);
        Map<String, Object> item = item("video-a", "video", 1);
        item.put("referenceAssetIds", List.of("missing"));

        List<String> errors = f.preflight.validate(USER, PROJECT, parse(item));

        assertTrue(errors.stream().anyMatch(e -> e.contains("asset") || e.contains("资产")), errors.toString());
    }

    @Test
    void unsupportedSpecFieldIsRejectedWhenTheModelDeclaresCapabilities() {
        Fixture f = fixture();
        when(f.catalog.findById("video-a")).thenReturn(model("video-a", "video"));
        Map<String, Object> item = item("video-a", "video", 1);
        item.put("spec", Map.of("aspectRatio", "9:16", "seed", 7));

        List<String> errors = f.preflight.validate(USER, PROJECT, parse(item));

        assertTrue(errors.stream().anyMatch(e -> e.contains("spec") || e.contains("不支持")), errors.toString());
    }

    @Test
    void declaredFixedFourFallbackAcceptsAspectRatioDurationResolutionQualityAndCount() {
        Fixture f = fixture();
        when(f.catalog.findById("legacy-video")).thenReturn(Map.of(
                "id", "legacy-video", "modality", "video", "enabled", true, "creditCost", 1,
                "metadataJson", "{}"));
        Map<String, Object> item = item("legacy-video", "video", 2);
        item.put("spec", Map.of("aspectRatio", "9:16", "durationSeconds", 5,
                "resolution", "720p", "quality", "standard", "count", 2));

        List<String> errors = f.preflight.validate(USER, PROJECT, parse(item));

        assertTrue(errors.isEmpty(), errors.toString());
    }

    @Test
    void insufficientBalanceIsReturnedAsAWarningNotAHardError() {
        Fixture f = fixture();
        when(f.catalog.findById("video-a")).thenReturn(model("video-a", "video"));
        when(f.credits.balance(USER)).thenReturn(0);

        GenerationBatchPreflight.Check check = f.preflight.check(USER, PROJECT, parse(item("video-a", "video", 1)));

        assertTrue(check.errors().isEmpty(), check.errors().toString());
        assertTrue(check.warnings().stream().anyMatch(w -> w.contains("积分") || w.contains("credit")),
                check.warnings().toString());
    }

    @Test
    void validModelAndAssetPass() {
        Fixture f = fixture();
        when(f.catalog.findById("video-a")).thenReturn(model("video-a", "video"));
        when(f.assets.findOwned(PROJECT, "asset_1", USER)).thenReturn(asset("asset_1", "image"));
        Map<String, Object> item = item("video-a", "video", 1);
        item.put("referenceAssetIds", List.of("asset_1"));

        List<String> errors = f.preflight.validate(USER, PROJECT, parse(item));

        assertTrue(errors.isEmpty(), errors.toString());
    }

    @Test
    void realLibraryImageAssetTypesAreAcceptedAsReferencesAndAudioRejected() {
        Fixture f = fixture();
        when(f.catalog.findById("image-a")).thenReturn(model("image-a", "image"));
        when(f.catalog.findById("video-a")).thenReturn(model("video-a", "video"));
        for (String type : List.of("reference_image", "character", "scene", "prop", "costume")) {
            String assetId = "ast_" + type;
            when(f.assets.findOwned(PROJECT, assetId, USER)).thenReturn(asset(assetId, type));
            assertTrue(f.preflight.validate(USER, PROJECT, parse(itemWithRef("image-a", "image", 1, assetId))).isEmpty(),
                    "image modality must accept " + type);
            assertTrue(f.preflight.validate(USER, PROJECT, parse(itemWithRef("video-a", "video", 1, assetId))).isEmpty(),
                    "video modality must accept " + type);
        }
        when(f.assets.findOwned(PROJECT, "ast_vid", USER)).thenReturn(asset("ast_vid", "video"));
        when(f.assets.findOwned(PROJECT, "ast_aud", USER)).thenReturn(asset("ast_aud", "audio"));
        assertTrue(f.preflight.validate(USER, PROJECT, parse(itemWithRef("video-a", "video", 1, "ast_vid"))).isEmpty());
        assertTrue(f.preflight.validate(USER, PROJECT, parse(itemWithRef("image-a", "image", 1, "ast_vid")))
                .stream().anyMatch(e -> e.contains("does not match")));
        assertTrue(f.preflight.validate(USER, PROJECT, parse(itemWithRef("video-a", "video", 1, "ast_aud")))
                .stream().anyMatch(e -> e.contains("does not match")));
    }

    @Test
    void checkDeduplicatesModelAndAssetLookupsAcrossItemsSharingResources() {
        Fixture f = fixture();
        when(f.catalog.findById("video-a")).thenReturn(model("video-a", "video"));
        when(f.assets.findOwned(PROJECT, "asset_1", USER)).thenReturn(asset("asset_1", "image"));
        List<Map<String, Object>> rawItems = List.of(
                itemWithRef("video-a", "video", 1, "asset_1"),
                itemWithRef("video-a", "video", 1, "asset_1"),
                itemWithRef("video-a", "video", 1, "asset_1"),
                itemWithRef("video-a", "video", 1, "asset_1"));

        GenerationBatchPreflight.Check check = f.preflight.check(USER, PROJECT,
                GenerationBatchRequest.parse(Map.of("items", rawItems)));

        assertTrue(check.errors().isEmpty(), check.errors().toString());
        assertEquals(12, check.totalCredits());
        verify(f.assets, times(1)).findOwned(PROJECT, "asset_1", USER);
        verify(f.catalog, times(2)).findById("video-a");
        verify(f.credits, times(1)).balance(USER);
    }

    private static Map<String, Object> itemWithRef(String modelId, String modality, int count, String assetId) {
        Map<String, Object> map = item(modelId, modality, count);
        map.put("referenceAssetIds", List.of(assetId));
        return map;
    }

    private static Fixture fixture() {
        Fixture f = new Fixture();
        when(f.credentials.configuredPlatformCodes(anyString())).thenReturn(Set.of());
        when(f.credentials.enabledPlatformCodes(anyString())).thenReturn(Set.of());
        when(f.catalog.enabledRoutePlatformCodes()).thenReturn(Map.of());
        when(f.catalog.findMetadataJson(anyString())).thenReturn(null);
        when(f.assets.findOwned(anyString(), anyString(), anyString())).thenReturn(null);
        when(f.credits.balance(anyString())).thenReturn(100);
        return f;
    }

    private static GenerationBatchRequest.Parsed parse(Map<String, Object> item) {
        return GenerationBatchRequest.parse(Map.of("items", List.of(item)));
    }

    private static Map<String, Object> item(String modelId, String modality, int count) {
        return new java.util.LinkedHashMap<>(Map.of(
                "modelId", modelId, "modality", modality, "prompt", "镜头",
                "spec", Map.of("aspectRatio", "9:16", "count", count)));
    }

    private static Map<String, Object> model(String id, String modality) {
        return Map.of("id", id, "modality", modality, "enabled", true,
                "creditCost", 3, "metadataJson", SCHEMA);
    }

    private static AssetEntity asset(String id, String type) {
        AssetEntity asset = new AssetEntity();
        asset.setId(id);
        asset.setProjectId(PROJECT);
        asset.setOwnerUserId(USER);
        asset.setType(type);
        asset.setStatus("ready");
        asset.setStorageUri("storage://object/" + id);
        return asset;
    }

    private static final class Fixture {
        final ModelCatalogRepository catalog = mock(ModelCatalogRepository.class);
        final UserProviderCredentialRepository credentials = mock(UserProviderCredentialRepository.class);
        final AssetRepository assets = mock(AssetRepository.class);
        final AssetContentReader contents = mock(AssetContentReader.class);
        final CreditCaseImpl credits = mock(CreditCaseImpl.class);
        final GenerationBilling billing = new GenerationBilling(credits, mock(
                io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository.class),
                catalog, credentials);
        final GenerationBatchPreflight preflight = new GenerationBatchPreflight(
                new ObjectMapper(), catalog, credentials, assets, contents, billing, credits);
    }
}
