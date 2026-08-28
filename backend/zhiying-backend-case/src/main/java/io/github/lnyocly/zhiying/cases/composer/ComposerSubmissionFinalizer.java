package io.github.lnyocly.zhiying.cases.composer;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.cases.library.GeneratedAssetRegistrar;
import io.github.lnyocly.zhiying.domain.composer.adapter.port.ComposerSubmissionFinalizerPort;
import io.github.lnyocly.zhiying.domain.composer.adapter.repository.ComposerSubmissionRepository;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerSubmission;
import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

/**
 * 视频桥接终态回调实现：把 generation 任务的终态翻译回 composer 提交的
 * succeeded（result=assetIds，正常结算）/ failed（退款）。终态写入与积分结算
 * 复用 {@link ComposerGenerationCaseImpl} 的唯一终态写入器，保证与 worker 路径同一套 CAS。
 */
@Component
public class ComposerSubmissionFinalizer implements ComposerSubmissionFinalizerPort {

    private static final Logger log = LoggerFactory.getLogger(ComposerSubmissionFinalizer.class);

    private final ComposerSubmissionRepository submissions;
    private final GeneratedAssetRegistrar assets;
    private final ComposerGenerationCaseImpl composer;
    private final ObjectMapper objectMapper;
    private final io.github.lnyocly.zhiying.cases.identity.NotificationCaseImpl notifications;
    private final io.github.lnyocly.zhiying.cases.studio.collab.CanvasCollabCase collab;

    /** Test-facing overload：无通知依赖。 */
    public ComposerSubmissionFinalizer(ComposerSubmissionRepository submissions, GeneratedAssetRegistrar assets,
                                       ComposerGenerationCaseImpl composer, ObjectMapper objectMapper) {
        this(submissions, assets, composer, objectMapper, null, null);
    }

    public ComposerSubmissionFinalizer(ComposerSubmissionRepository submissions, GeneratedAssetRegistrar assets,
                                       ComposerGenerationCaseImpl composer, ObjectMapper objectMapper,
                                       io.github.lnyocly.zhiying.cases.identity.NotificationCaseImpl notifications) {
        this(submissions, assets, composer, objectMapper, notifications, null);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public ComposerSubmissionFinalizer(ComposerSubmissionRepository submissions, GeneratedAssetRegistrar assets,
                                       ComposerGenerationCaseImpl composer, ObjectMapper objectMapper,
                                       io.github.lnyocly.zhiying.cases.identity.NotificationCaseImpl notifications,
                                       io.github.lnyocly.zhiying.cases.studio.collab.CanvasCollabCase collab) {
        this.submissions = submissions;
        this.assets = assets;
        this.composer = composer;
        this.objectMapper = objectMapper;
        this.notifications = notifications;
        this.collab = collab;
    }

    @Override
    public void onVideoTaskSucceeded(String submissionId, StorageService.StoredFile video) {
        ComposerSubmission current = find(submissionId);
        if (current == null) return;
        String assetId = null;
        try {
            assetId = assets.register(projectIdOf(current), current.userId(), "video", null, video);
        } catch (Exception exception) {
            log.warn("composer finalizer: asset register failed for {}: {}", submissionId, exception.toString());
        }
        if (assetId == null) {
            composer.completeFailure(current, "asset_registration_failed", "生成结果未能登记为项目资产。");
            return;
        }
        composer.completeSuccess(current, Map.of("assetIds", List.of(assetId)));
        if (notifications != null) notifications.trySend(current.userId(), "generation_succeeded", "生成完成",
                "你的生成任务已完成，结果已存入项目资产。", projectIdOf(current));
        if (collab != null) collab.notifyGenerationDone(projectIdOf(current), submissionId, "succeeded");
    }

    @Override
    public void onVideoTaskFailed(String submissionId, String errorCode, String errorMessage) {
        ComposerSubmission current = find(submissionId);
        if (current == null) return;
        composer.completeFailure(current,
                errorCode == null || errorCode.isBlank() ? "generation_provider_error" : errorCode,
                errorMessage == null || errorMessage.isBlank() ? "视频生成失败。" : errorMessage);
        if (notifications != null) notifications.trySend(current.userId(), "generation_failed", "生成失败",
                errorMessage == null || errorMessage.isBlank() ? "视频生成失败。" : errorMessage, projectIdOf(current));
        if (collab != null) collab.notifyGenerationDone(projectIdOf(current), submissionId, "failed");
    }

    private ComposerSubmission find(String submissionId) {
        try {
            ComposerSubmission current = submissions.findByIdForWorker(submissionId).orElse(null);
            if (current == null) return null;
            if (ComposerSubmissionTerminalWriter.isTerminal(current.status())) return null;
            return current;
        } catch (Exception exception) {
            log.warn("composer finalizer: cannot load submission {}: {}", submissionId, exception.toString());
            return null;
        }
    }

    /** projectId 只存在于 draftJson（提交行不冗余存储）。 */
    private String projectIdOf(ComposerSubmission submission) {
        try {
            String projectId = objectMapper.readTree(submission.draftJson()).path("projectId").asText(null);
            return projectId == null || projectId.isBlank() ? null : projectId;
        } catch (Exception exception) {
            return null;
        }
    }
}
