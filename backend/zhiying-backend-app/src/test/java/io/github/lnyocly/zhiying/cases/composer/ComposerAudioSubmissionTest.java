package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerDraftRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerQuoteResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionResponseDTO;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.SubscriptionCaseImpl;
import io.github.lnyocly.zhiying.cases.library.GeneratedAssetRegistrar;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditAccountRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.SubscriptionRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.CreditAccountEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;
import io.github.lnyocly.zhiying.domain.billing.model.entity.SubscriptionEntity;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerQuoteRepository;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerQuote;
import io.github.lnyocly.zhiying.domain.generation.adapter.port.AudioGenerationPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.domain.story.adapter.port.TextGenerationPort;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.domain.studio.model.entity.ProjectEntity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Composer 音频模态：TTS 同步合成、克隆参考音频 URL/dataUri 透传、结果注册资产。 */
class ComposerAudioSubmissionTest {
    private final ObjectMapper json = new ObjectMapper();
    private final FakeProjects projects = new FakeProjects();
    private final FakeQuotes quotes = new FakeQuotes();
    private final FakeSubmissions submissions = new FakeSubmissions();
    private final FakeAccounts accounts = new FakeAccounts(100);
    private final FakeLedger ledger = new FakeLedger();
    private final FakeAssets assets = new FakeAssets();
    private final FakeAssetFiles assetFiles = new FakeAssetFiles();
    private final FakeAudioProvider audioProvider = new FakeAudioProvider();
    private final FakeAssetContentReader assetContent = new FakeAssetContentReader();
    private ComposerGenerationCaseImpl service;

    @BeforeEach
    void setUp() {
        service = new ComposerGenerationCaseImpl(
                () -> "user-1", projects, quotes, submissions, new CreditCaseImpl(accounts, ledger),
                new SubscriptionCaseImpl(new FakeSubscriptions()), new FakeModels(), null, new FakeTextProvider(),
                new ComposerMediaGenerator(null, audioProvider,
                        new GeneratedAssetRegistrar(assets, assetFiles, new io.github.lnyocly.zhiying.cases.library.FakeLibraryObjects()), assetContent, null),
                null, json, 300, false);
    }

    @Test
    void audioSubmitSynthesizesAndRegistersAsset() {
        ComposerDraftRequestDTO draft = audioDraft("audio-plain", Map.of());

        ComposerSubmissionResponseDTO submitted = submit(draft);

        assertEquals("succeeded", submitted.status());
        assertEquals(1, submitted.result().assetIds().size());
        assertEquals("project-1", audioProvider.projectId);
        assertEquals("local-chatterbox", audioProvider.model);
        assertEquals("旁白文本", audioProvider.input);
        assertNull(audioProvider.voice);
        assertNull(audioProvider.promptAudioUrl);
        assertEquals(1, assets.rows.size());
        assertEquals("audio", assets.rows.get(0).getType());
        assertEquals(95, accounts.balance);
    }

    /** 克隆：referenceAssetId → presign URL 透传 + voice 透传。 */
    @Test
    void audioClonePassesPromptAudioUrlAndVoice() {
        ComposerDraftRequestDTO draft = audioDraft("audio-clone",
                Map.of("audio", Map.of("referenceAssetId", "ast-ref", "voice", "narrator")));

        ComposerSubmissionResponseDTO submitted = submit(draft);

        assertEquals("succeeded", submitted.status());
        assertEquals("https://pub.example/ast-ref?sig=1", audioProvider.promptAudioUrl);
        assertEquals("narrator", audioProvider.voice);
    }

    /** presign 不可用 → 参考音频回落 data:audio base64（不走图片缩放重编码）。 */
    @Test
    void audioCloneFallsBackToAudioDataUri() {
        assetContent.presignAvailable = false;
        ComposerDraftRequestDTO draft = audioDraft("audio-datauri",
                Map.of("audio", Map.of("referenceAssetId", "ast-ref")));

        ComposerSubmissionResponseDTO submitted = submit(draft);

        assertEquals("succeeded", submitted.status());
        assertTrue(audioProvider.promptAudioUrl.startsWith("data:audio/wav;base64,"),
                audioProvider.promptAudioUrl);
    }

    @Test
    void audioPromptFallsBackToRichText() {
        ComposerDraftRequestDTO draft = new ComposerDraftRequestDTO("1", "project-1", "node-1",
                "audio", "audio", "generate", "  ", Map.of("text", "只能从富文本取内容"),
                List.of(), "local-chatterbox", Map.of(), "audio-blank");

        ComposerQuoteResponseDTO quote = service.quote(draft);
        ComposerSubmissionResponseDTO submitted =
                service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));

        assertEquals("succeeded", submitted.status());
        assertEquals("只能从富文本取内容", audioProvider.input);
    }

    private ComposerSubmissionResponseDTO submit(ComposerDraftRequestDTO draft) {
        ComposerQuoteResponseDTO quote = service.quote(draft);
        return service.submit(new ComposerSubmissionRequestDTO(quote.quoteId(), draft));
    }

    private ComposerDraftRequestDTO audioDraft(String requestId, Map<String, Object> parameters) {
        return new ComposerDraftRequestDTO("1", "project-1", "node-1", "audio", "audio", "generate",
                "旁白文本", null, List.of(), "local-chatterbox", parameters, requestId);
    }

    private static final class FakeAudioProvider implements AudioGenerationPort {
        String projectId;
        String model;
        String input;
        String voice;
        String promptAudioUrl;
        RuntimeException failWith;

        public boolean isConfigured() { return true; }

        public StorageService.StoredFile synthesize(String userId, String projectId, String model, String input,
                                                    String voice, String promptAudioUrl) {
            if (failWith != null) throw failWith;
            this.projectId = projectId;
            this.model = model;
            this.input = input;
            this.voice = voice;
            this.promptAudioUrl = promptAudioUrl;
            return new StorageService.StoredFile("storage://project-1/audio/a.mp3", "sha-a", 2048, "a.mp3", "audio/mpeg");
        }
    }

    private static final class FakeAssetContentReader
            implements io.github.lnyocly.zhiying.domain.library.adapter.port.AssetContentReader {
        boolean presignAvailable = true;

        public StorageService.StoredContent read(String projectId, String assetId) {
            return new StorageService.StoredContent(new byte[]{1, 2, 3}, "audio/wav");
        }

        @Override
        public String presignGetUrl(String projectId, String assetId, java.time.Duration ttl) {
            return presignAvailable ? "https://pub.example/" + assetId + "?sig=1" : null;
        }
    }

    private static final class FakeModels implements ModelCatalogRepository {
        public List<Map<String, Object>> listEnabled(String modality) {
            return "audio".equals(modality) ? List.of(audioRow()) : List.of();
        }
        public Map<String, Object> findById(String id) {
            return "local-chatterbox".equals(id) ? audioRow() : null;
        }
        private static Map<String, Object> audioRow() {
            Map<String, Object> row = new HashMap<>();
            row.put("id", "local-chatterbox"); row.put("modality", "audio"); row.put("providerId", "local-tts");
            row.put("protocol", "provider_native"); row.put("displayName", "本地 TTS");
            row.put("enabled", true); row.put("supportsVision", false); row.put("supportsTools", false);
            row.put("creditCost", 5); row.put("minModelTier", "free");
            return row;
        }
    }

    private static final class FakeTextProvider implements TextGenerationPort {
        public boolean isConfigured() { return true; }
        public String defaultModelId() { return "gpt-5.6-sol"; }
        public ChatResult chat(String userId, String modelId, String userText, List<Map<String, String>> history) {
            return new ChatResult("# ok", "specai", modelId, "openai_chat_completions", 1, 1, true);
        }
    }

    private static final class FakeProjects implements ProjectRepository {
        private final ProjectEntity project;
        private FakeProjects() {
            project = new ProjectEntity();
            project.setId("project-1");
            project.setOwnerUserId("user-1");
            project.setStatus("active");
        }
        public List<ProjectEntity> listByOwner(String ownerUserId) { return List.of(project); }
        public ProjectEntity findOwned(String id, String ownerUserId) {
            return project.getId().equals(id) && project.getOwnerUserId().equals(ownerUserId) ? project : null;
        }
        public String findRole(String projectId, String userId) {
            return findOwned(projectId, userId) != null ? ROLE_OWNER : null;
        }
        public int insert(ProjectEntity value) { return 1; }
        public int updateOwned(ProjectEntity value) { return 1; }
        public int softDeleteOwned(String id, String ownerUserId, Instant deletedAt, Instant updatedAt) { return 1; }
    }

    private static final class FakeAccounts implements CreditAccountRepository {
        private int balance;
        private int frozen;
        private FakeAccounts(int balance) { this.balance = balance; }
        public CreditAccountEntity findById(String userId) {
            CreditAccountEntity account = new CreditAccountEntity(); account.setUserId(userId);
            account.setBalance(balance); account.setFrozen(frozen); return account;
        }
        public int upsert(String userId, int value, int held, Instant now) { balance = value; frozen = held; return 1; }
        public int freeze(String userId, int amount, Instant now) {
            if (balance < amount) return 0; balance -= amount; frozen += amount; return 1;
        }
        public int settle(String userId, int amount, Instant now) { frozen -= amount; return 1; }
        public int refund(String userId, int amount, Instant now) { frozen -= amount; balance += amount; return 1; }
        public int deduct(String userId, int amount, Instant now) { if (balance < amount) return 0; balance -= amount; return 1; }
        public int grant(String userId, int amount, Instant now) { balance += amount; return 1; }
        public List<CreditAccountEntity> listAll() { return List.of(findById("user-1")); }
    }

    private static final class FakeLedger implements CreditLedgerRepository {
        private final Map<String, String> refs = new HashMap<>();
        private final Map<String, LedgerEntryEntity> values = new HashMap<>();
        public int insert(LedgerEntryEntity entry) {
            String key = entry.getRefType() + ":" + entry.getRefId();
            refs.put(key, entry.getId());
            values.put(entry.getType() + ":" + key, entry);
            return 1;
        }
        public List<LedgerEntryEntity> listByUser(String userId, int limit) { return List.of(); }
        public int countByRef(String refType, String refId) { return refs.containsKey(refType + ":" + refId) ? 1 : 0; }
        public LedgerEntryEntity findByRef(String type, String refType, String refId) {
            return values.get(type + ":" + refType + ":" + refId);
        }
    }

    private static final class FakeSubscriptions implements SubscriptionRepository {
        private final PlanEntity free = new PlanEntity();
        private FakeSubscriptions() { free.setId("free"); free.setModelTier("free"); free.setEnabled(true); }
        public List<PlanEntity> listEnabledPlans() { return List.of(free); }
        public List<PlanEntity> listAllPlans() { return List.of(free); }
        public PlanEntity findPlanById(String id) { return free; }
        public int upsertPlan(String id, String name, int price, int monthly, String tier, int concurrent, boolean enabled, int order, Map<String, Boolean> entitlements, Instant now) { return 1; }
        public SubscriptionEntity findUserSubscription(String userId) { return null; }
        public int upsertSubscription(String userId, String planId, Instant expiresAt, Instant now) { return 1; }
    }

    private static final class FakeQuotes implements ComposerQuoteRepository {
        private final Map<String, ComposerQuote> values = new HashMap<>();
        public Optional<ComposerQuote> findById(String id, String userId) {
            return Optional.ofNullable(values.get(id)).filter(q -> q.userId().equals(userId));
        }
        public Optional<ComposerQuote> findByClientRequestId(String userId, String requestId) {
            return values.values().stream().filter(q -> q.userId().equals(userId) && q.clientRequestId().equals(requestId)).findFirst();
        }
        public boolean insertIfAbsent(ComposerQuote value) {
            if (values.values().stream().anyMatch(q -> q.userId().equals(value.userId()) && q.clientRequestId().equals(value.clientRequestId()))) return false;
            values.put(value.quoteId(), value); return true;
        }
        public void update(ComposerQuote value) { values.put(value.quoteId(), value); }
    }

    private static final class FakeSubmissions implements ComposerSubmissionRepository {
        private final Map<String, io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission> values
                = new HashMap<>();
        public Optional<io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission> findById(String id, String userId) {
            return Optional.ofNullable(values.get(id)).filter(s -> s.userId().equals(userId));
        }
        public Optional<io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission> findByClientRequestId(String userId, String requestId) {
            return values.values().stream().filter(s -> s.userId().equals(userId) && s.clientRequestId().equals(requestId)).findFirst();
        }
        public boolean insertIfAbsent(io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission value) {
            values.put(value.submissionId(), value); return true;
        }
        public int update(io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission value) {
            values.put(value.submissionId(), value); return 1;
        }
        public int updateTerminalIfActive(io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission value) {
            var current = values.get(value.submissionId());
            if (current == null || !("queued".equals(current.status()) || "running".equals(current.status()))) return 0;
            values.put(value.submissionId(), value);
            return 1;
        }
        public int updateClaimedTerminal(io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission value,
                                         int expectedAttemptCount) {
            var current = values.get(value.submissionId());
            if (current == null || !"running".equals(current.status()) || current.attemptCount() != expectedAttemptCount) return 0;
            values.put(value.submissionId(), value);
            return 1;
        }
        public Optional<io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission> claim(
                String id, String leaseOwner, java.time.Instant leaseUntil, java.time.Instant now) {
            var value = values.get(id);
            if (value == null || "running".equals(value.status())) return Optional.empty();
            var running = new io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission(
                    value.submissionId(), value.userId(), value.clientRequestId(), value.quoteId(),
                    value.draftFingerprint(), value.draftJson(), "running", value.modality(), value.taskId(),
                    value.reservedCredits(), value.progress(), value.attemptCount() + 1, value.resultJson(),
                    value.errorCode(), value.errorMessage(), value.createdAt(), now);
            values.put(id, running);
            return Optional.of(running);
        }
    }

    private static final class FakeAssets implements AssetRepository {
        private final List<AssetEntity> rows = new ArrayList<>();
        public List<AssetEntity> listByProject(String projectId, String ownerUserId) { return rows; }
        public AssetEntity findOwned(String projectId, String assetId, String ownerUserId) { return null; }
        public AssetEntity findByProject(String projectId, String assetId) { return null; }
        public int insert(AssetEntity asset) { rows.add(asset); return 1; }
        public int updateOwned(AssetEntity asset) { return 1; }
        public int softDeleteOwned(String projectId, String assetId, String ownerUserId,
                                   Instant deletedAt, Instant updatedAt) { return 1; }
    }

    private static final class FakeAssetFiles implements AssetFileRepository {
        private final List<AssetFileEntity> rows = new ArrayList<>();
        public List<AssetFileEntity> listByAsset(String assetId) { return rows; }
        public int insert(AssetFileEntity file) { rows.add(file); return 1; }
    }
}
