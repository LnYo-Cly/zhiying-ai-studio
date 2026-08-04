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

    void assignPlan(String userId, String planId);

    boolean canAccessModel(String userId, String minTier);

    void requireModelAccess(String userId, String minTier, String modelId);

    PlanEntity findPlan(String planId);
}
