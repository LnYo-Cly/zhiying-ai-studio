package io.github.lnyocly.zhiying.domain.library.adapter.port;

import io.github.lnyocly.zhiying.domain.library.model.entity.TranscriptSegment;

import java.util.List;

/**
 * ASR 转写端口（契约 transcription-v1 §3，模型中立）：入参为已抽出的音轨字节，
 * 不暴露供应商私有字段。供应商响应缺 duration/segments 或段缺 start/end 时，
 * 由适配器抛 provider_schema_invalid；provider 实例缺失/停用/凭据不可用抛
 * asr_provider_unavailable，不静默降级。
 */
public interface AsrTranscriptionPort {

    boolean isConfigured();

    /**
     * @param userId 发起转写的用户——BYOK 解析维度：用户自带该平台凭据时叠加
     *               渠道密钥，否则回落平台实例凭据。
     */
    AsrResult transcribe(String userId, byte[] audioBytes) throws Exception;

    /** model 记录实际生成所用模型（落 asset_transcript.model，便于供应商漂移后追溯）。 */
    record AsrResult(String model, Double duration, String language, List<TranscriptSegment> segments) {
    }
}
