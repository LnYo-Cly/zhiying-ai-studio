package io.github.lnyocly.zhiying.cases.composer;

import io.github.lnyocly.zhiying.api.agent.dto.ModelCatalogItemResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerDraftRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerQuoteResponseDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionRequestDTO;
import io.github.lnyocly.zhiying.api.composer.dto.ComposerSubmissionResponseDTO;

import java.util.List;

public interface IComposerGenerationCase {
    List<ModelCatalogItemResponseDTO> listModels(String modality);

    ComposerQuoteResponseDTO quote(ComposerDraftRequestDTO request);

    ComposerSubmissionResponseDTO submit(ComposerSubmissionRequestDTO request);

    ComposerSubmissionResponseDTO get(String submissionId);

    ComposerSubmissionResponseDTO cancel(String submissionId);
}
