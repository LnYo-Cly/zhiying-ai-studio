package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.PlanResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.SavePlanRequestDTO;
import io.github.lnyocly.zhiying.domain.billing.model.entity.PlanEntity;

import java.util.List;

public interface ISubscriptionCase {
    List<PlanResponseDTO> listEnabledPlanResponses();

    List<PlanResponseDTO> listAllPlanResponses();

    PlanResponseDTO findPlanResponse(String planId);

    void savePlan(SavePlanRequestDTO request);

    PlanResponseDTO userPlanResponse(String userId);

    /** 当前生效套餐实体：无有效订阅回落 free plan；entitlement resolver 复用同一份解析。 */
    PlanEntity userPlan(String userId);

    void assignPlan(String userId, String planId);

    boolean canAccessModel(String userId, String minTier);

    void requireModelAccess(String userId, String minTier, String modelId);

    PlanEntity findPlan(String planId);
}
