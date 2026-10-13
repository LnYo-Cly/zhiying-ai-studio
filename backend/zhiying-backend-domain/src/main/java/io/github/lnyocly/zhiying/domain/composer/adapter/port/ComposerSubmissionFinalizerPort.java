package io.github.lnyocly.zhiying.domain.composer.adapter.port;

import io.github.lnyocly.zhiying.domain.library.adapter.port.StorageService;

/**
 * 视频模态桥接的终态回调：Composer 提交把长耗时视频生成交给 generation 任务后，
 * 由任务侧在终态时回调本端口，把提交推进到 succeeded / failed。
 *
 * <p>端口由 composer 域定义、case 层实现；调用方（generation worker/executor）不感知
 * composer 的提交存储与积分结算细节。
 */
public interface ComposerSubmissionFinalizerPort {

    /** 视频任务成功且结果已转存：注册资产并把提交推 succeeded（result=assetIds）。 */
    void onVideoTaskSucceeded(String submissionId, StorageService.StoredFile video);

    /** 视频任务失败/取消/转存失败：把提交推 failed 并退还积分。 */
    void onVideoTaskFailed(String submissionId, String errorCode, String errorMessage);
}
