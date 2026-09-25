package io.github.lnyocly.zhiying.domain.library.adapter.port;

import io.github.lnyocly.zhiying.domain.library.model.entity.TranscriptSegment;

import java.util.List;

/**
 * ASR 转写端口（契约 transcription-v1 §3，模型中立）：入参为已抽出的音轨字节，
 * 不暴露供应商私有字段。供应商响应缺 duration/segments 或段缺 start/end 时，
 * 由适配器抛 provider_schema_invalid；env 缺 key 抛 asr_provider_unavailable，不静默降级。
 */
public interface AsrTranscriptionPort {

    boolean isConfigured();

    AsrResult transcribe(byte[] audioBytes) throws Exception;

    /** model 记录实际生成所用模型（落 asset_transcript.model，便于供应商漂移后追溯）。 */
    record AsrResult(String model, Double duration, String language, List<TranscriptSegment> segments) {
    }
}
