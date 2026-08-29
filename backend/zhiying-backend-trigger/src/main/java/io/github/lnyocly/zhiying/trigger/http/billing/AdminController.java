package io.github.lnyocly.zhiying.trigger.http.billing;

import io.github.lnyocly.zhiying.api.agent.dto.AgentSkillResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.DeleteAgentSkillRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelCapabilityResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelDefinitionResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelRouteResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveAgentSkillRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveModelCapabilityRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveModelCatalogRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.SaveModelRouteRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.AssignSubscriptionRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.GrantCreditsRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.LedgerEntryResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.PaymentOrderResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.PlanResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.ProviderResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.SavePlanRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.SaveProviderRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.UserCreditsResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.UpdateUserRoleRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.UpdateUserStatusRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.UserSummaryResponseDTO;
import io.github.lnyocly.zhiying.cases.agent.IAgentSkillCatalogCase;
import io.github.lnyocly.zhiying.cases.agent.IModelCatalogAdminCase;
import io.github.lnyocly.zhiying.cases.billing.ICreditCase;
import io.github.lnyocly.zhiying.cases.billing.IPaymentCase;
import io.github.lnyocly.zhiying.cases.billing.IProviderCase;
import io.github.lnyocly.zhiying.cases.billing.ISubscriptionCase;
import io.github.lnyocly.zhiying.cases.identity.IIdentityAdminCase;
import io.github.lnyocly.zhiying.cases.identity.IIdentityCase;
import io.github.lnyocly.zhiying.cases.operations.IAuditLogCase;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * Internal admin console API. Only staff/admin roles can reach this (enforced by
 * {@code SaTokenSecurityConfig}). Never exposed to ordinary users.
 */
@RestController
@RequestMapping("/api/v1/admin")
public class AdminController {

    private final IProviderCase providerService;
    private final io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderRoutePort providerRouteService;
    private final io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderCallLogQueryPort providerCallLogService;
    private final ISubscriptionCase subscriptionService;
    private final ICreditCase creditService;
    private final IAgentSkillCatalogCase skillService;
    private final IModelCatalogAdminCase modelCatalogService;
    private final IIdentityAdminCase identityAdminService;
    private final IPaymentCase paymentService;
    private final IAuditLogCase auditLogCase;
    private final IIdentityCase identityCase;

    @Autowired
    public AdminController(IProviderCase providerService,
                           io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderRoutePort providerRouteService,
                           io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderCallLogQueryPort providerCallLogService,
                           ISubscriptionCase subscriptionService,
                           ICreditCase creditService,
                           IAgentSkillCatalogCase skillService,
                           IModelCatalogAdminCase modelCatalogService,
                           IIdentityAdminCase identityAdminService,
                           IPaymentCase paymentService,
                           IAuditLogCase auditLogCase,
                           IIdentityCase identityCase) {
        this.providerService = providerService;
        this.providerRouteService = providerRouteService;
        this.providerCallLogService = providerCallLogService;
        this.subscriptionService = subscriptionService;
        this.creditService = creditService;
        this.skillService = skillService;
        this.modelCatalogService = modelCatalogService;
        this.identityAdminService = identityAdminService;
        this.paymentService = paymentService;
        this.auditLogCase = auditLogCase;
        this.identityCase = identityCase;
    }

    /** Compatibility constructor for existing unit tests and small host integrations. */
    public AdminController(IProviderCase providerService,
                           ISubscriptionCase subscriptionService,
                           ICreditCase creditService) {
        this(providerService, null, null, subscriptionService, creditService, null, null, null, null, null, null);
    }

    @GetMapping("/users")
    public List<UserSummaryResponseDTO> listUsers(@RequestParam(required = false) String q) {
        requireIdentityAdminService();
        return identityAdminService.listUsers(q);
    }

    @PostMapping("/users/{userId}/status")
    public UserSummaryResponseDTO updateUserStatus(@PathVariable String userId,
                                                   @RequestBody UpdateUserStatusRequestDTO request) {
        requireIdentityAdminService();
        UserSummaryResponseDTO updated = identityAdminService.updateStatus(userId, request == null ? null : request.status());
        audit("admin.user.status", userId, "ok", Map.of("status", updated.status() == null ? "" : updated.status()));
        return updated;
    }

    @PostMapping("/users/{userId}/role")
    public UserSummaryResponseDTO updateUserRole(@PathVariable String userId,
                                                 @RequestBody UpdateUserRoleRequestDTO request) {
        requireIdentityAdminService();
        UserSummaryResponseDTO updated = identityAdminService.updateRole(userId, request == null ? null : request.role());
        audit("admin.user.role", userId, "ok", Map.of("role", updated.role() == null ? "" : updated.role()));
        return updated;
    }

    @PostMapping("/users/{userId}/kickout")
    public Map<String, Object> kickoutUser(@PathVariable String userId) {
        requireIdentityAdminService();
        identityAdminService.kickout(userId);
        audit("admin.user.kickout", userId, "ok", Map.of());
        return Map.of("ok", true);
    }

    @GetMapping("/providers")
    public List<ProviderResponseDTO> listProviders() {
        return providerService.listAllResponses();
    }

    @PostMapping("/providers")
    public Map<String, Object> saveProvider(@RequestBody SaveProviderRequestDTO request) {
        boolean enabled = request.enabled() == null || request.enabled();
        providerService.save(
                request.id(),
                request.platformCode(),
                request.displayName(),
                request.baseUrl(),
                request.apiKey(),
                request.credentialName(),
                request.credentialPurpose(),
                enabled,
                request.sortOrder() == null ? 0 : request.sortOrder(),
                request.channelName()
        );
        audit("admin.provider.save", request.id(), "ok", Map.of("enabled", enabled));
        return Map.of("ok", true);
    }

    @DeleteMapping("/providers/{id}")
    public Map<String, Object> deleteProvider(@PathVariable String id) {
        boolean ok = providerService.delete(id);
        audit("admin.provider.delete", id, ok ? "ok" : "miss", Map.of());
        return Map.of("ok", ok);
    }

    // ── 模型路由 CRUD（多渠道调度配置） ──────────────────────────────

    @GetMapping("/models/{modelId}/routes")
    public List<Map<String, Object>> listModelRoutes(@PathVariable String modelId) {
        return providerRouteService.listRoutes(modelId);
    }

    @PostMapping("/models/{modelId}/routes")
    public Map<String, Object> createModelRoute(@PathVariable String modelId,
                                              @RequestBody SaveModelRouteRequestDTO request) {
        String routeId = providerRouteService.saveRoute(
                modelId, request.providerInstanceId(), request.credentialId(),
                request.modality(), request.operation(),
                request.priority() == null ? 1 : request.priority(),
                request.weight() == null ? 1 : request.weight(),
                request.enabled() == null || request.enabled());
        audit("admin.model_route.save", modelId, "ok", Map.of("routeId", routeId,
                "provider", request.providerInstanceId()));
        return Map.of("ok", true, "routeId", routeId);
    }

    @DeleteMapping("/models/{modelId}/routes/{routeId}")
    public Map<String, Object> deleteModelRoute(@PathVariable String modelId, @PathVariable String routeId) {
        boolean ok = providerRouteService.deleteRoute(modelId, routeId);
        audit("admin.model_route.delete", routeId, ok ? "ok" : "miss", Map.of());
        return Map.of("ok", ok);
    }

    // ── 供应商调用日志 ─────────────────────────────────────────────────

    @GetMapping("/provider-call-logs")
    public Map<String, Object> listProviderCallLogs(
            @RequestParam(required = false) String modelId,
            @RequestParam(required = false) String providerInstanceId,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "50") int limit,
            @RequestParam(defaultValue = "0") int offset) {
        List<Map<String, Object>> logs = providerCallLogService.list(modelId, providerInstanceId, status, limit, offset);
        long total = providerCallLogService.count(modelId, providerInstanceId, status);
        return Map.of("items", logs, "total", total);
    }

    @GetMapping("/models")
    public List<ModelDefinitionResponseDTO> listModels() {
        requireModelCatalogService();
        return modelCatalogService.listModels();
    }

    @PostMapping("/models")
    public ModelDefinitionResponseDTO saveModel(@RequestBody SaveModelCatalogRequestDTO request) {
        requireModelCatalogService();
        ModelDefinitionResponseDTO saved = modelCatalogService.saveModel(request);
        audit("admin.model.save", request.id(), "ok", Map.of());
        return saved;
    }


    @PostMapping("/model-routes")
    public ModelRouteResponseDTO saveModelRoute(@RequestBody io.github.lnyocly.zhiying.api.agent.dto.SaveModelRouteRequestDTO request) {
        requireModelCatalogService();
        ModelRouteResponseDTO saved = modelCatalogService.saveRoute(request);
        audit("admin.model_route.save", request.modelId(), "ok", Map.of());
        return saved;
    }

    @GetMapping("/models/{modelId}/capabilities")
    public List<ModelCapabilityResponseDTO> listModelCapabilities(@PathVariable String modelId) {
        requireModelCatalogService();
        return modelCatalogService.listCapabilities(modelId);
    }

    @PostMapping("/model-capabilities")
    public ModelCapabilityResponseDTO saveModelCapability(@RequestBody SaveModelCapabilityRequestDTO request) {
        requireModelCatalogService();
        ModelCapabilityResponseDTO saved = modelCatalogService.saveCapability(request);
        audit("admin.model_capability.save", request.modelId(), "ok", Map.of());
        return saved;
    }

    @GetMapping("/plans")
    public List<PlanResponseDTO> listPlans() {
        return subscriptionService.listAllPlanResponses();
    }

    @PostMapping("/plans")
    public Map<String, Object> savePlan(@RequestBody SavePlanRequestDTO request) {
        subscriptionService.savePlan(request);
        audit("admin.plan.save", request.id(), "ok", Map.of());
        return Map.of("ok", true);
    }

    @GetMapping("/users/{userId}/credits")
    public UserCreditsResponseDTO userCredits(@PathVariable String userId) {
        PlanResponseDTO plan = subscriptionService.userPlanResponse(userId);
        return new UserCreditsResponseDTO(userId, creditService.balance(userId), plan == null ? null : plan.name());
    }

    @GetMapping("/users/{userId}/credits/ledger")
    public List<LedgerEntryResponseDTO> userCreditLedger(@PathVariable String userId,
                                                         @RequestParam(defaultValue = "30") int limit) {
        int size = Math.max(1, Math.min(limit, 100));
        return creditService.historyResponses(userId, size);
    }

    @PostMapping("/users/{userId}/credits/grant")
    public Map<String, Object> grantCredits(@PathVariable String userId,
                                            @RequestBody GrantCreditsRequestDTO request) {
        int amount = request.amount() == null ? 0 : request.amount();
        String note = request.note() == null ? "admin_grant" : request.note();
        creditService.grant(userId, amount, note);
        audit("admin.credit.grant", userId, "ok", Map.of("amount", amount));
        return Map.of("ok", true, "balance", creditService.balance(userId));
    }

    @PostMapping("/users/{userId}/subscription")
    public Map<String, Object> assignSubscription(@PathVariable String userId,
                                                  @RequestBody AssignSubscriptionRequestDTO request) {
        subscriptionService.assignPlan(userId, request.planId());
        PlanResponseDTO plan = subscriptionService.findPlanResponse(request.planId());
        if (plan != null && plan.creditsMonthly() > 0) {
            creditService.grantMonthly(userId, plan.creditsMonthly(), plan.id());
        }
        audit("admin.subscription.assign", userId, "ok", Map.of("planId", request.planId()));
        return Map.of("ok", true);
    }

    @GetMapping("/orders")
    public List<PaymentOrderResponseDTO> listOrders(@RequestParam(defaultValue = "1") int page,
                                                    @RequestParam(defaultValue = "20") int size) {
        requirePaymentService();
        return paymentService.listAllOrderResponses(page, size);
    }

    @GetMapping("/skills")
    public List<AgentSkillResponseDTO> listSkills() {
        return skillService == null ? List.of() : skillService.list();
    }

    @PostMapping("/skills")
    public AgentSkillResponseDTO saveSkill(@RequestBody SaveAgentSkillRequestDTO request) {
        requireSkillService();
        AgentSkillResponseDTO saved = skillService.save(request);
        audit("admin.skill.save", request.id(), "ok", Map.of());
        return saved;
    }

    /** Skill IDs stay in JSON bodies; they are never placed in a browser/page URL. */
    @PostMapping("/skills/delete")
    public Map<String, Object> deleteSkill(@RequestBody DeleteAgentSkillRequestDTO request) {
        requireSkillService();
        boolean ok = skillService.delete(request);
        audit("admin.skill.delete", request.id(), ok ? "ok" : "miss", Map.of());
        return Map.of("ok", ok);
    }

    private void audit(String action, String target, String result, Map<String, ?> metadata) {
        if (auditLogCase == null) {
            return;
        }
        String actor = identityCase == null ? null : identityCase.currentUserId();
        auditLogCase.record(actor, action, target == null ? "-" : target, result, metadata);
    }

    private void requireSkillService() {
        if (skillService == null) throw new IllegalStateException("Skill catalog is unavailable");
    }

    private void requireModelCatalogService() {
        if (modelCatalogService == null) throw new IllegalStateException("Model catalog is unavailable");
    }

    private void requireIdentityAdminService() {
        if (identityAdminService == null) throw new IllegalStateException("Identity admin service is unavailable");
    }

    private void requirePaymentService() {
        if (paymentService == null) throw new IllegalStateException("Payment service is unavailable");
    }
}
