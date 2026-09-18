package io.github.lnyocly.zhiying.infrastructure.generation.adapter.port;

import io.github.lnyocly.zhiying.domain.generation.adapter.port.VideoGenerationAdapter;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationError;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskStatus;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

@Component
public class VideoGenerationPortAdapter implements VideoGenerationAdapter {
    private final io.github.lnyocly.zhiying.infrastructure.generation.gateway.VideoGenerationAdapter delegate;

    public VideoGenerationPortAdapter(
            io.github.lnyocly.zhiying.infrastructure.generation.gateway.VideoGenerationAdapter delegate
    ) {
        this.delegate = delegate;
    }

    @Override
    public String model() {
        return "seedance";
    }

    @Override
    public boolean supports(String model) {
        // The delegate resolves catalog model ids via ai_model_route plus the legacy
        // chatfire fallback; gating on the two legacy aliases here stranded every catalog
        // video model in QUEUED until timeout.
        return delegate.supports(model);
    }

    @Override
    public AdapterCapabilities capabilities() {
        return new AdapterCapabilities(true, true, true, true, true, 15, 4);
    }

    @Override
    public SubmittedTask submit(GenerationTask task) {
        try {
            return new SubmittedTask(delegate.submit(task));
        } catch (Exception exception) {
            throw new IllegalStateException("video generation submit failed: " + exception, exception);
        }
    }

    @Override
    public ProviderTaskStatus poll(GenerationTask task) {
        try {
            io.github.lnyocly.zhiying.infrastructure.generation.gateway.VideoGenerationAdapter.ProviderTaskStatus response = delegate.poll(task);
            GenerationTaskStatus status = io.github.lnyocly.zhiying.infrastructure.generation.gateway.VideoGenerationAdapter.mapStatus(response.status());
            List<ProviderCandidate> candidates = response.videoUrl() == null || response.videoUrl().isBlank()
                    ? List.of()
                    : List.of(new ProviderCandidate(
                            task.taskId() + "_c1", response.videoUrl(), null, null, null, Map.of(), null));
            GenerationError error = response.errorMessage() == null ? null
                    : new GenerationError("generation_provider_error", response.errorMessage(), false);
            return new ProviderTaskStatus(status, task.providerTaskId(), candidates, error);
        } catch (Exception exception) {
            throw new IllegalStateException("video generation poll failed: " + exception, exception);
        }
    }

    @Override
    public NormalizedCandidate normalizeCandidate(ProviderCandidate candidate) {
        return new NormalizedCandidate(candidate.candidateId(), candidate.videoUri(), candidate.thumbnailUri(),
                candidate.tailFrameUri(), candidate.durationMs(), candidate.providerMetadata());
    }
}
