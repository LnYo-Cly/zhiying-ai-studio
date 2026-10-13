package io.github.lnyocly.zhiying.cases.generation;

/**
 * 生成任务的计费归属：真实 miss 的配额冻结挂在谁名下。
 * TASK（默认）由任务自身冻结 {@code gen_freeze}+taskId 并按 gen_settle/gen_refund 收尾；
 * COMPOSER 表示本次创建的预留已由 {@code composer_freeze}+submissionId 持有，
 * 任务自身不产生任何 gen_* 资金行（避免双冻），Composer 侧自行结算/退款。
 */
public enum GenerationChargeOwner {
    TASK,
    COMPOSER
}
