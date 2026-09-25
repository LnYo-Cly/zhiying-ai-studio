package io.github.lnyocly.zhiying.cases.composer;

import java.util.List;

/**
 * 视频/图片 → 结构化分镜（G11「解析→分镜」）：多模态 LLM 按镜头切分，
 * 输出与前端 StoryboardShot 对齐的字段枚举（shotSize/cameraMove 英文枚举值）。
 */
public interface IShotListParseCase {

    ShotListResult parse(ShotListRequest request);

    record ShotListRequest(String storageUri, String url, String kind) {
    }

    /** 单镜头结构（index 从 1 起；shotSize/cameraMove 为英文枚举字符串）。 */
    record ShotItem(Integer index, String title, String shotSize, String cameraMove,
                    String visual, String dialogue, String sfx, Double durationSeconds) {
    }

    record ShotListResult(List<ShotItem> shots, String model) {
    }
}
