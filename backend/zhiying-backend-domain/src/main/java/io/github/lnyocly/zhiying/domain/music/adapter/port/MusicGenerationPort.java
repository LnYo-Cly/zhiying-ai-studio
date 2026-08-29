package io.github.lnyocly.zhiying.domain.music.adapter.port;

/**
 * BGM 生成端口（Suno 类异步任务渠道）：submit 拿渠道任务号，poll 到终态。
 * 领域不感知 ai4j / Suno 协议细节。
 */
public interface MusicGenerationPort {

    boolean isConfigured();

    /** 提交生成，返回渠道任务 id。 */
    String submit(MusicSubmission submission) throws Exception;

    /** 轮询渠道任务；未终态时 audioUrl/failReason 为 null。 */
    MusicTaskSnapshot poll(String providerTaskId) throws Exception;

    /** BGM 创作参数（字段与渠道 SunoMusicRequest 核心集对齐）。 */
    record MusicSubmission(
            String prompt,
            String tags,
            String title,
            String gptDescriptionPrompt,
            Boolean makeInstrumental,
            String negativeTags,
            String mv
    ) {
    }

    /** 渠道任务快照：status 为 success/failed 之一时即终态。 */
    record MusicTaskSnapshot(String status, String audioUrl, String failReason) {

        public boolean succeeded() {
            return "success".equals(status);
        }

        public boolean terminal() {
            return succeeded() || "failed".equals(status);
        }
    }
}
