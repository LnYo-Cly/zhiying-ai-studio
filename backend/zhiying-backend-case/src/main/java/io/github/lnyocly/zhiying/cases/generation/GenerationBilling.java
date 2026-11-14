package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.billing.ByokCatalogScope;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.domain.agent.adapter.repository.ModelCatalogRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.UserProviderCredentialRepository;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.CreditLedgerRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.LedgerEntryEntity;
import io.github.lnyocly.zhiying.domain.generation.model.GenerationTask;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.Set;

/**
 * 生成任务的积分配额归属：创建路径在真实 miss 后、入队前经 {@link #freezeForNewTask}
 * 冻结 {@code gen_freeze}+taskId；终态面由执行器/取消入口按同一 ref 结算（{@code gen_settle}）
 * 或退款（{@code gen_refund}）。settle/refund 经 CreditCaseImpl 幂等账本/预留守卫，
 * 重复调用或竞态下不会产生第二次资金行；无 gen_freeze 行的任务（BYOK、无属主、
 * COMPOSER 归属）天然无结算义务。
 */
@Component
public class GenerationBilling {

    private static final Logger log = LoggerFactory.getLogger(GenerationBilling.class);

    private final CreditCaseImpl credits;
    private final CreditLedgerRepository ledger;
    private final ModelCatalogRepository modelCatalog;
    private final UserProviderCredentialRepository userCredentials;

    public GenerationBilling(CreditCaseImpl credits, CreditLedgerRepository ledger,
                             ModelCatalogRepository modelCatalog,
                             UserProviderCredentialRepository userCredentials) {
        this.credits = credits;
        this.ledger = ledger;
        this.modelCatalog = modelCatalog;
        this.userCredentials = userCredentials;
    }

    /**
     * 新任务入队前的配额冻结：BYOK 常驻但凭据未就绪的模型硬拒绝（不静默回落平台计费）；
     * 就绪 user 域模型计 0 不产生资金行；平台价按目录 creditCost 冻结，
     * 额度不足由 {@link CreditCaseImpl#freeze} 抛 402 INSUFFICIENT_CREDITS。
     */
    public void freezeForNewTask(GenerationTask task) {
        String userId = task.ownerUserId();
        if (userId == null || userId.isBlank()) {
            return; // 历史无属主共享数据：无人可计，不产生冻结。
        }
        requireServingCredentialReady(userId, task.model());
        int cost = platformCreditCost(userId, task.model());
        if (cost > 0) {
            credits.freeze(userId, cost, "gen_freeze", task.taskId());
        }
    }

    /**
     * 按实际落库终态收尾资金：SUCCEEDED→结算，FAILED/CANCELLED→退款，非终态→空转。
     * 取消与 worker 竞态时以此为准——已存成功不得退款（首个终态胜出，其资金动作是结算）。
     */
    public void settleForTerminal(GenerationTask task) {
        switch (task.status()) {
            case SUCCEEDED -> settle(task.taskId());
            case FAILED, CANCELLED -> refund(task.taskId());
            default -> { }
        }
    }

    /** 任务到达成功终态后结算本次冻结；无 gen_freeze 行则空转。 */
    public void settle(String taskId) {
        LedgerEntryEntity freeze = ledger.findByRef("freeze", "gen_freeze", taskId);
        if (freeze == null) {
            return;
        }
        try {
            credits.settle(freeze.getUserId(), Math.abs(freeze.getAmount()), "gen_settle", taskId);
        } catch (Exception exception) {
            // Task is already terminal: rethrow would break the worker loop or turn a
            // cancel into a 500. The scheduled reconciliation sweep owns the retry.
            log.error("generation credit settle failed taskId={} user={} err={}",
                    taskId, freeze.getUserId(), exception.toString());
        }
    }

    /** 任务失败/耗尽/消费前取消后释放冻结；无 gen_freeze 行则空转，重复调用幂等。 */
    public void refund(String taskId) {
        LedgerEntryEntity freeze = ledger.findByRef("freeze", "gen_freeze", taskId);
        if (freeze == null) {
            return;
        }
        try {
            credits.refund(freeze.getUserId(), Math.abs(freeze.getAmount()), "gen_refund", taskId);
        } catch (Exception exception) {
            // Task is already terminal: rethrow would break the worker loop or turn a
            // cancel into a 500. The scheduled reconciliation sweep owns the retry.
            log.error("generation credit refund failed taskId={} user={} err={}",
                    taskId, freeze.getUserId(), exception.toString());
        }
    }

    /**
     * 与 Studio 审批同一判据：条目已常驻（全部 enabled 路由平台 ⊆ 已配置凭据）但
     * 凭据未就绪（启用集未全覆盖）时拒绝创建，避免「我的模型」静默回落平台计费。
     */
    private void requireServingCredentialReady(String userId, String modelId) {
        if (userCredentials == null || modelId == null || modelId.isBlank()) {
            return;
        }
        Set<String> configured = userCredentials.configuredPlatformCodes(userId);
        if (configured.isEmpty()) {
            return;
        }
        Map<String, Set<String>> routes = modelCatalog.enabledRoutePlatformCodes();
        if (ByokCatalogScope.resident(modelId, routes, configured)
                && !ByokCatalogScope.userScoped(modelId, routes, userCredentials.enabledPlatformCodes(userId))) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "MODEL_CREDENTIAL_REQUIRED",
                    "该模型已归入「我的模型」，请先在设置中启用对应平台凭据（BYOK）。", false);
        }
    }

    /** 平台计费价：就绪 user 域模型计 0；目录行缺失/无 creditCost 按 1（宁多收不泄漏）。 */
    private int platformCreditCost(String userId, String modelId) {
        Map<String, Object> model = modelCatalog == null || modelId == null || modelId.isBlank()
                ? null : modelCatalog.findById(modelId);
        if (model == null) {
            return 1;
        }
        Set<String> covered = userCredentials == null ? Set.of() : userCredentials.enabledPlatformCodes(userId);
        if (ByokCatalogScope.userScoped(modelId, modelCatalog.enabledRoutePlatformCodes(), covered)) {
            return 0;
        }
        Object cost = model.get("creditCost");
        return cost instanceof Number number ? number.intValue() : 1;
    }
}
