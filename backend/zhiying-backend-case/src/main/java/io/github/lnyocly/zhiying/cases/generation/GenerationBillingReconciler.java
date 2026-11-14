package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditReservationRepository;
import io.github.lnyocly.zhiying.domain.generation.adapter.repository.GenerationTaskRepository;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;

/**
 * Y7-PR0 冻结对账：settle/refund 的行内失败只告警，task 已终态但预留仍停在 frozen。
 * 挂在 {@link GenerationJobWorker#rescan()} 上，按 task 真实终态重放幂等资金动作
 * （CreditCaseImpl 的 reservation/ledger 守卫挡住重复记账），不新建调度，也不让
 * 调用方因计费失败重新抛异常。
 */
@Component
public class GenerationBillingReconciler {

    private static final String FREEZE_REF_TYPE = "gen_freeze";

    private final CreditReservationRepository reservations;
    private final GenerationTaskRepository tasks;
    private final GenerationBilling billing;
    private final long graceMs;
    private final int batchSize;

    public GenerationBillingReconciler(
            CreditReservationRepository reservations,
            GenerationTaskRepository tasks,
            GenerationBilling billing,
            @Value("${zhiying.generation.billing.reconcile.grace-ms:600000}") long graceMs,
            @Value("${zhiying.generation.billing.reconcile.batch-size:100}") int batchSize) {
        this.reservations = reservations;
        this.tasks = tasks;
        this.billing = billing;
        this.graceMs = graceMs;
        this.batchSize = batchSize;
    }

    /**
     * One bounded round: frozen reservations older than the grace period whose task
     * has itself been terminal past the grace period. Terminal-but-fresh rows are left
     * to the inline settle/refund; non-terminal rows are still owned by the worker.
     *
     * @return reservations whose terminal action was replayed (0..batchSize)
     */
    public int reconcile() {
        Instant cutoff = Instant.now().minusMillis(graceMs);
        List<String> frozen = reservations.listFrozenRefs(FREEZE_REF_TYPE, cutoff, Math.max(1, batchSize));
        int reconciled = 0;
        for (String taskId : frozen) {
            GenerationTask task = tasks.findById(taskId).orElse(null);
            if (task == null || !task.status().isTerminal()) {
                continue;
            }
            Instant completedAt = task.completedAt() == null ? task.updatedAt() : task.completedAt();
            if (completedAt == null || !completedAt.isBefore(cutoff)) {
                continue;
            }
            billing.settleForTerminal(task);
            reconciled++;
        }
        return reconciled;
    }
}
