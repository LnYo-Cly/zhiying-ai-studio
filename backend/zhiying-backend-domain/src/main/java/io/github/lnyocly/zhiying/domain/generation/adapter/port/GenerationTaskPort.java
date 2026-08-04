package io.github.lnyocly.zhiying.domain.generation.adapter.port;

import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import java.util.List;

public interface GenerationTaskPort {
    List<GenerationTask> findPending(int limit);
}
