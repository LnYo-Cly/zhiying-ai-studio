package io.github.lnyocly.zhiying.cases.library;

import io.github.lnyocly.zhiying.api.library.dto.TranscriptResponseDTO;

/** 资产转写（契约 transcription-v1）：POST 同步执行，GET 读已存，DELETE 清理。 */
public interface ITranscriptionCase {

    TranscriptResponseDTO transcribe(String assetId);

    TranscriptResponseDTO get(String assetId);

    void delete(String assetId);
}
