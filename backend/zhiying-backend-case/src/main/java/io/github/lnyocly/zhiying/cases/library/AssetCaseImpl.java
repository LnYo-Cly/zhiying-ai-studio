package io.github.lnyocly.zhiying.cases.library;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.library.dto.AssetFileResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetDeliveryResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetListResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.AssetResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.CompleteUploadRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.CreateAssetRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.InitiateUploadRequestDTO;
import io.github.lnyocly.zhiying.api.library.dto.InitiateUploadResponseDTO;
import io.github.lnyocly.zhiying.api.library.dto.UpdateAssetRequestDTO;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.AssetFileEntity;
import io.github.lnyocly.zhiying.domain.library.model.entity.LibraryObjectEntity;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import io.github.lnyocly.zhiying.domain.library.adapter.port.AssetDeliverySigner;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetFileRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.AssetRepository;
import io.github.lnyocly.zhiying.domain.library.adapter.repository.LibraryObjectRepository;
import io.github.lnyocly.zhiying.domain.studio.adapter.repository.ProjectRepository;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.operations.AuditLogCaseImpl;
import io.github.lnyocly.zhiying.cases.operations.FeatureFlagCaseImpl;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class AssetCaseImpl implements IAssetCase {

    private static final String ASSET_SCHEMA = "asset.v1";
    private static final String ASSET_LIST_SCHEMA = "asset-list.v1";
    private static final String FILE_SCHEMA = "asset-file.v1";
    private static final long DELIVERY_TTL_SECONDS = 300;
    private static final Set<String> ALLOWED_TYPES = Set.of(
            "character", "scene", "reference_image", "prop", "costume",
            "voice", "audio", "video", "other"
    );
    private static final Set<String> ALLOWED_STATUSES = Set.of("active", "archived");
    private static final Set<String> ALLOWED_FILE_KINDS = Set.of("original", "preview", "other");

    private final ProjectRepository projects;
    private final AssetRepository assets;
    private final AssetFileRepository files;
    private final LibraryObjectRepository objects;
    private final CurrentUserPort currentUser;
    private final StorageService storage;
    private final AssetDeliverySigner deliverySigner;
    private final ObjectMapper objectMapper;
    private final FeatureFlagCaseImpl featureFlags;
    private final AuditLogCaseImpl audit;
    private final io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard accessGuard;
    private final TransactionTemplate transactions;

    public AssetCaseImpl(
            ProjectRepository projects, AssetRepository assets, AssetFileRepository files,
            LibraryObjectRepository objects, CurrentUserPort currentUser, StorageService storage,
            AssetDeliverySigner deliverySigner, ObjectMapper objectMapper, FeatureFlagCaseImpl featureFlags,
            AuditLogCaseImpl audit, io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard accessGuard) {
        this(projects, assets, files, objects, currentUser, storage, deliverySigner,
                objectMapper, featureFlags, audit, accessGuard, null);
    }

    @Autowired
    public AssetCaseImpl(
            ProjectRepository projects, AssetRepository assets, AssetFileRepository files,
            LibraryObjectRepository objects, CurrentUserPort currentUser, StorageService storage,
            AssetDeliverySigner deliverySigner, ObjectMapper objectMapper, FeatureFlagCaseImpl featureFlags,
            AuditLogCaseImpl audit, io.github.lnyocly.zhiying.cases.studio.ProjectAccessGuard accessGuard,
            PlatformTransactionManager transactionManager) {
        this.projects = projects;
        this.assets = assets;
        this.accessGuard = accessGuard;
        this.files = files;
        this.objects = objects;
        this.currentUser = currentUser;
        this.storage = storage;
        this.deliverySigner = deliverySigner;
        this.objectMapper = objectMapper;
        this.featureFlags = featureFlags;
        this.audit = audit;
        this.transactions = transactionManager == null ? null : new TransactionTemplate(transactionManager);
    }

    public AssetListResponseDTO list(String projectId, String type, String status) {
        requireProject(projectId, ProjectRepository.ROLE_VIEWER);
        String typeFilter = type == null || type.isBlank() ? null : supportedType(type);
        String statusFilter = status == null || status.isBlank() ? null : supportedStatus(status);
        List<AssetEntity> matched = assets.listByProject(projectId, currentUser.userId()).stream()
                .filter(asset -> typeFilter == null || typeFilter.equals(asset.getType()))
                .filter(asset -> statusFilter == null || statusFilter.equals(asset.getStatus()))
                .toList();
        if (matched.isEmpty()) {
            return new AssetListResponseDTO(ASSET_LIST_SCHEMA, List.of());
        }
        Map<String, List<AssetFileEntity>> filesByAsset = files.listByAssets(
                matched.stream().map(AssetEntity::getId).toList());
        List<AssetResponseDTO> items = matched.stream()
                .map(asset -> toResponse(asset, filesByAsset.getOrDefault(asset.getId(), List.of())))
                .toList();
        return new AssetListResponseDTO(ASSET_LIST_SCHEMA, items);
    }

    @Transactional
    public AssetResponseDTO create(String projectId, CreateAssetRequestDTO request) {
        requireProject(projectId, ProjectRepository.ROLE_EDITOR);
        requireAssetWrite(projectId);
        Instant now = Instant.now();
        AssetEntity asset = new AssetEntity(
                "ast_" + UUID.randomUUID(),
                projectId,
                currentUser.userId(),
                supportedType(request.type()),
                requiredName(request.name()),
                supportedStatus(request.status()),
                serializeTags(request.tags()),
                serializeMetadata(request.metadata()),
                null,
                null,
                null,
                now,
                now
        );
        assets.insert(asset);
        audit.record(currentUser.userId(), "asset.create", asset.getId(), "success");
        return toResponse(asset);
    }

    public AssetResponseDTO get(String projectId, String assetId) {
        requireProject(projectId, ProjectRepository.ROLE_VIEWER);
        return toResponse(requireAsset(projectId, assetId));
    }

    @Transactional
    public AssetResponseDTO update(String projectId, String assetId, UpdateAssetRequestDTO request) {
        requireProject(projectId, ProjectRepository.ROLE_EDITOR);
        requireAssetWrite(assetId);
        AssetEntity asset = requireAsset(projectId, assetId);
        asset.setName(request.name() == null ? asset.getName() : requiredName(request.name()));
        asset.setTags(request.tags() == null ? asset.getTags() : serializeTags(request.tags()));
        asset.setStatus(request.status() == null ? asset.getStatus() : supportedStatus(request.status()));
        asset.setMetadata(request.metadata() == null ? asset.getMetadata() : serializeMetadata(request.metadata()));
        asset.setUpdatedAt(Instant.now());
        if (assets.updateOwned(asset) != 1) {
            throw assetNotFound();
        }
        audit.record(currentUser.userId(), "asset.update", assetId, "success");
        return toResponse(asset);
    }

    public AssetFileResponseDTO upload(String projectId, String assetId, String kind, MultipartFile file) {
        requireProject(projectId, ProjectRepository.ROLE_EDITOR);
        requireAssetWrite(assetId);
        requireAsset(projectId, assetId);
        String fileKind = supportedFileKind(kind);
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException exception) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "asset_file_read_failed", "文件读取失败", false);
        }
        // 大文件读取与内容寻址落盘放在事务外，避免上传网络/磁盘 I/O 长占数据库连接池。
        LibraryObjects.StoredObject saved = LibraryObjects.storeDeduped(
                objects, storage, projectId, assetId, fileKind,
                bytes, file.getOriginalFilename(), file.getContentType());
        LibraryObjectEntity object = saved.object();
        StorageService.StoredFile stored = saved.stored();
        AssetFileResponseDTO response = inTransaction(() -> {
            AssetEntity asset = requireAsset(projectId, assetId);
            Instant now = Instant.now();
            AssetFileEntity assetFile = ensureFileRow(
                    assetId, fileKind, object, stored.originalFilename(), stored.contentType(), now);
            if (asset.getStorageUri() == null || asset.getStorageUri().isBlank()) {
                asset.setStorageUri(object.getStorageUri());
            }
            if ("preview".equals(fileKind)) {
                asset.setPreviewUri(object.getStorageUri());
            }
            asset.setUpdatedAt(now);
            if (assets.updateOwned(asset) != 1) {
                throw assetNotFound();
            }
            return toResponse(asset, assetFile);
        });
        audit.record(currentUser.userId(), "asset.upload", assetId, "success");
        return response;
    }

    private <T> T inTransaction(java.util.function.Supplier<T> action) {
        return transactions == null ? action.get() : transactions.execute(status -> action.get());
    }

    /**
     * 引用行幂等键 (assetId, objectHash, kind):已存在即返回（上传/complete 重试安全）,
     * 否则建行。是 upload/initiate 命中/complete 的唯一建行入口。
     */
    private AssetFileEntity ensureFileRow(
            String assetId, String kind, LibraryObjectEntity object,
            String originalFilename, String contentType, Instant now) {
        AssetFileEntity existing = files.findByAssetAndHash(assetId, object.getContentHash(), kind);
        if (existing != null) {
            return existing;
        }
        AssetFileEntity assetFile = new AssetFileEntity(
                "asf_" + UUID.randomUUID(),
                assetId,
                kind,
                object.getStorageUri(),
                object.getContentHash(),
                object.getSizeBytes(),
                originalFilename,
                contentType,
                now
        );
        assetFile.setObjectHash(object.getContentHash());
        files.insert(assetFile);
        return assetFile;
    }

    /**
     * 内容寻址对象是否可用于复用:行 ready **且**物理对象仍可读。
     *
     * ready 只是记账断言,存储端点/桶切换或外部删除后可能与物理现实不符;此时复用会给出
     * 「秒传成功」而内容取回失败。全部复用点(upload 直传 / initiateUpload 秒传 /
     * completeUpload 收尾 / 音轨提取)必须走同一判定,否则漏一个就漏一条假成功路径。
     */
    private boolean reusableObject(LibraryObjectEntity object) {
        return LibraryObjects.isReusable(storage, object);
    }

    public InitiateUploadResponseDTO initiateUpload(
            String projectId, String assetId, InitiateUploadRequestDTO request) {
        requireProject(projectId, ProjectRepository.ROLE_EDITOR);
        requireAssetWrite(assetId);
        requireAsset(projectId, assetId);
        String fileKind = supportedFileKind(request.kind());
        LibraryObjectEntity object = objects.findByHash(request.contentHash());
        // 存储可达性探测（HTTP HEAD/磁盘 I/O）放在事务外，避免秒传握手期间长占数据库连接池。
        if (!reusableObject(object)) {
            // 未命中或对象已不可达:让客户端真的上传字节,由 upload 重新落盘并复活对象行。
            return InitiateUploadResponseDTO.uploadRequired();
        }
        // 判重命中（秒传）:只建幂等引用行,零物理写。
        InitiateUploadResponseDTO response = inTransaction(() -> {
            AssetEntity asset = requireAsset(projectId, assetId);
            AssetFileEntity file = ensureFileRow(
                    assetId, fileKind, object, request.fileName(), request.contentType(), Instant.now());
            return InitiateUploadResponseDTO.ready(file.getId(), deliveryUrl(asset, file));
        });
        audit.record(currentUser.userId(), "asset.upload.dedup", assetId, "success");
        return response;
    }

    public AssetFileResponseDTO completeUpload(
            String projectId, String assetId, CompleteUploadRequestDTO request) {
        requireProject(projectId, ProjectRepository.ROLE_EDITOR);
        requireAssetWrite(assetId);
        requireAsset(projectId, assetId);
        String fileKind = supportedFileKind(request.kind());
        LibraryObjectEntity object = objects.findByHash(request.contentHash());
        if (!reusableObject(object)) {
            throw new ApiProblem(HttpStatus.CONFLICT, "asset_upload_required",
                    "对象未就绪,请先上传字节再 complete", true);
        }
        AssetFileResponseDTO response = inTransaction(() -> {
            AssetEntity asset = requireAsset(projectId, assetId);
            Instant now = Instant.now();
            AssetFileEntity file = ensureFileRow(
                    assetId, fileKind, object, request.fileName(), object.getContentType(), now);
            mergeMediaMetadata(asset, request.metadata());
            if (asset.getStorageUri() == null || asset.getStorageUri().isBlank()) {
                asset.setStorageUri(object.getStorageUri());
            }
            if ("preview".equals(fileKind)) {
                asset.setPreviewUri(object.getStorageUri());
            }
            asset.setUpdatedAt(now);
            if (assets.updateOwned(asset) != 1) {
                throw assetNotFound();
            }
            return toResponse(asset, file);
        });
        audit.record(currentUser.userId(), "asset.upload.complete", assetId, "success");
        return response;
    }

    /** 客户端提取的媒体元数据并入 asset.metadata 的 media 键（整体替换该键）。 */
    private void mergeMediaMetadata(AssetEntity asset, CompleteUploadRequestDTO.MediaMetadata media) {
        if (media == null
                || (media.durationSeconds() == null && media.widthPx() == null && media.heightPx() == null)) {
            return;
        }
        try {
            com.fasterxml.jackson.databind.node.ObjectNode root =
                    asset.getMetadata() == null || asset.getMetadata().isBlank()
                            ? objectMapper.createObjectNode()
                            : (com.fasterxml.jackson.databind.node.ObjectNode) objectMapper.readTree(asset.getMetadata());
            com.fasterxml.jackson.databind.node.ObjectNode mediaNode = objectMapper.createObjectNode();
            if (media.durationSeconds() != null) {
                mediaNode.put("durationSeconds", media.durationSeconds());
            }
            if (media.widthPx() != null) {
                mediaNode.put("widthPx", media.widthPx());
            }
            if (media.heightPx() != null) {
                mediaNode.put("heightPx", media.heightPx());
            }
            root.set("media", mediaNode);
            asset.setMetadata(objectMapper.writeValueAsString(root));
        } catch (Exception exception) {
            throw new ApiProblem(HttpStatus.UNPROCESSABLE_ENTITY, "asset_metadata_invalid",
                    "资产 metadata 必须是 JSON 对象", false);
        }
    }

    @Transactional
    public void delete(String projectId, String assetId) {
        requireProject(projectId, ProjectRepository.ROLE_EDITOR);
        requireAssetWrite(assetId);
        if (assets.findOwnedForUpdate(projectId, assetId, currentUser.userId()) == null) {
            throw assetNotFound();
        }
        List<AssetFileEntity> assetFiles = files.listByAsset(assetId);
        if (assets.softDeleteOwned(projectId, assetId, currentUser.userId(), Instant.now(), Instant.now()) != 1) {
            throw assetNotFound();
        }
        releaseObjectReferences(assetFiles);
        audit.record(currentUser.userId(), "asset.delete", assetId, "success");
    }

    /**
     * 引用计数删除:对每个被引用的内容对象,事务内锁行后数活引用
     * (引用行所属资产未软删)。归零则标 deleting,提交后物理删并按 uri 条件删行;
     * 无对象行的历史文件(独占 uri)同样提交后删,语义只此一条路径。
     */
    private void releaseObjectReferences(List<AssetFileEntity> assetFiles) {
        Set<String> orphanUris = new LinkedHashSet<>();
        Set<String> objectHashes = new LinkedHashSet<>();
        for (AssetFileEntity file : assetFiles) {
            if (file.getObjectHash() == null) {
                if (file.getStorageUri() != null) {
                    orphanUris.add(file.getStorageUri());
                }
            } else {
                objectHashes.add(file.getObjectHash());
            }
        }
        List<LibraryObjectEntity> reclaimable = new ArrayList<>();
        for (String hash : objectHashes) {
            LibraryObjectEntity object = objects.lockByHash(hash);
            if (object == null) {
                continue;
            }
            if (objects.countLiveReferences(hash) == 0
                    && objects.markDeleting(hash) == 1) {
                reclaimable.add(object);
            }
        }
        runAfterCommit(() -> {
            for (LibraryObjectEntity object : reclaimable) {
                storage.delete(object.getStorageUri());
                objects.deleteByHashAndUri(object.getContentHash(), object.getStorageUri());
            }
            for (String uri : orphanUris) {
                storage.delete(uri);
            }
        });
    }

    /** 物理删除走网络/磁盘,不持有事务锁;无活跃事务(单测)时直接执行。 */
    private void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    @Override
    public AssetDeliveryResponseDTO deliver(
            String projectId,
            String assetId,
            String fileId,
            long expires,
            String signature
    ) {
        // 签名投递端点经 <img> 匿名加载：不取登录态，授权完全由 URL 内 HMAC 承担
        //（owner 绑定 + 过期 + 常量时间比较）。资产行自身即证明项目存在与归属，
        // requireProject（按当前用户验项目所有权）在这里既多余也不成立。
        AssetEntity asset = assets.findByProject(projectId, assetId);
        if (asset == null) {
            throw assetNotFound();
        }
        long now = Instant.now().getEpochSecond();
        if (expires < now || expires > now + DELIVERY_TTL_SECONDS + 30) {
            throw new ApiProblem(HttpStatus.FORBIDDEN, "asset_delivery_expired", "资产读取地址已过期", false);
        }
        String ownerUserId = asset.getOwnerUserId();
        if (!deliverySigner.verify(projectId, assetId, fileId, ownerUserId, expires, signature)) {
            throw new ApiProblem(HttpStatus.FORBIDDEN, "asset_delivery_signature_invalid", "资产读取签名无效", false);
        }
        AssetFileEntity file = files.findById(assetId, fileId);
        if (file == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "asset_file_not_found", "资产文件不存在", false);
        }
        StorageService.StoredContent content = storage.read(file.getStorageUri());
        String contentType = content.contentType() == null || content.contentType().isBlank()
                ? file.getContentType()
                : content.contentType();
        return new AssetDeliveryResponseDTO(content.content(), contentType, file.getOriginalFilename());
    }

    private void requireProject(String projectId, String minRole) {
        accessGuard.requireAccess(projectId, minRole);
    }

    private AssetEntity requireAsset(String projectId, String assetId) {
        AssetEntity asset = assets.findOwned(projectId, assetId, currentUser.userId());
        if (asset == null) {
            throw assetNotFound();
        }
        return asset;
    }

    private void requireAssetWrite(String target) {
        if (!featureFlags.enabled(FeatureFlagCaseImpl.ASSET_WRITE)) {
            audit.record(currentUser.userId(), "asset.write", target, "denied");
            throw new ApiProblem(HttpStatus.LOCKED, "asset_write_disabled", "资产写入已临时关闭", false);
        }
    }

    private AssetResponseDTO toResponse(AssetEntity asset) {
        return toResponse(asset, files.listByAsset(asset.getId()));
    }

    private AssetResponseDTO toResponse(AssetEntity asset, List<AssetFileEntity> assetFiles) {
        AssetFileEntity preferred = assetFiles.stream()
                .filter(file -> "preview".equals(file.getKind()))
                .findFirst()
                .orElseGet(() -> assetFiles.stream().findFirst().orElse(null));
        return new AssetResponseDTO(
                "asset.v2",
                asset.getId(),
                asset.getProjectId(),
                asset.getType(),
                asset.getName(),
                asset.getStatus(),
                parseTags(asset.getTags()),
                null,
                null,
                preferred == null ? null : deliveryUrl(asset, preferred),
                parseMetadata(asset.getMetadata()),
                assetFiles.stream().map(file -> toResponse(asset, file)).toList(),
                asset.getCreatedAt(),
                asset.getUpdatedAt()
        );
    }

    private AssetFileResponseDTO toResponse(AssetEntity asset, AssetFileEntity file) {
        return new AssetFileResponseDTO(
                "asset-file.v2",
                file.getId(),
                file.getAssetId(),
                file.getKind(),
                null,
                deliveryUrl(asset, file),
                file.getChecksumSha256(),
                file.getSizeBytes(),
                file.getOriginalFilename(),
                file.getContentType(),
                file.getCreatedAt()
        );
    }

    private String deliveryUrl(AssetEntity asset, AssetFileEntity file) {
        long expires = Instant.now().plusSeconds(DELIVERY_TTL_SECONDS).getEpochSecond();
        String signature = deliverySigner.sign(
                asset.getProjectId(), asset.getId(), file.getId(), asset.getOwnerUserId(), expires);
        return "/api/v1/projects/" + asset.getProjectId()
                + "/assets/" + asset.getId()
                + "/files/" + file.getId()
                + "/content?expires=" + expires
                + "&signature=" + signature;
    }

    private String supportedType(String type) {
        String value = type == null ? "" : type.trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_TYPES.contains(value)) {
            throw new ApiProblem(HttpStatus.UNPROCESSABLE_ENTITY, "asset_type_unsupported", "不支持的资产类型", false);
        }
        return value;
    }

    private String supportedStatus(String status) {
        if (status == null || status.isBlank()) {
            return "active";
        }
        String value = status.trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_STATUSES.contains(value)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "资产状态仅支持 active 或 archived", false);
        }
        return value;
    }

    private String supportedFileKind(String kind) {
        String value = kind == null ? "" : kind.trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_FILE_KINDS.contains(value)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "文件 kind 仅支持 original、preview 或 other", false);
        }
        return value;
    }

    private String requiredName(String name) {
        String value = name == null ? "" : name.trim();
        if (value.isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "资产名称不能为空", false);
        }
        if (value.length() > 120) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "资产名称不能超过 120 个字符", false);
        }
        return value;
    }

    private String serializeTags(List<String> tags) {
        List<String> normalized = tags == null ? List.of() : tags.stream()
                .filter(tag -> tag != null && !tag.isBlank())
                .map(String::trim)
                .distinct()
                .toList();
        if (normalized.size() > 50) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "invalid_request", "资产标签不能超过 50 个", false);
        }
        try {
            return objectMapper.writeValueAsString(normalized);
        } catch (Exception exception) {
            throw new IllegalStateException("无法序列化资产标签", exception);
        }
    }

    private String serializeMetadata(JsonNode metadata) {
        if (metadata == null) {
            return "{}";
        }
        if (!metadata.isObject()) {
            throw new ApiProblem(HttpStatus.UNPROCESSABLE_ENTITY, "asset_metadata_invalid", "资产 metadata 必须是 JSON 对象", false);
        }
        return metadata.toString();
    }

    private List<String> parseTags(String tags) {
        try {
            JsonNode node = objectMapper.readTree(tags == null ? "[]" : tags);
            if (!node.isArray()) {
                return List.of();
            }
            return node.valueStream().map(JsonNode::asText).toList();
        } catch (Exception exception) {
            throw new IllegalStateException("资产标签数据损坏", exception);
        }
    }

    private JsonNode parseMetadata(String metadata) {
        try {
            return objectMapper.readTree(metadata == null ? "{}" : metadata);
        } catch (Exception exception) {
            throw new IllegalStateException("资产 metadata 数据损坏", exception);
        }
    }

    private ApiProblem assetNotFound() {
        return new ApiProblem(HttpStatus.NOT_FOUND, "asset_not_found", "资产不存在或无权访问", false);
    }
}
