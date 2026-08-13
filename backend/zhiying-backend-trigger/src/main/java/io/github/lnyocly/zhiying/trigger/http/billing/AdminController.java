package io.github.lnyocly.zhiying.trigger.http.billing;

import io.github.lnyocly.zhiying.cases.billing.ICreditCase;
import io.github.lnyocly.zhiying.cases.billing.IProviderCase;
import io.github.lnyocly.zhiying.cases.billing.ISubscriptionCase;
import io.github.lnyocly.zhiying.cases.agent.IAgentSkillCatalogCase;
import io.github.lnyocly.zhiying.cases.agent.IModelCatalogAdminCase;
import io.github.lnyocly.zhiying.api.agent.dto.AgentSkillResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.DeleteAgentSkillRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelCapabilityResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelDefinitionResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.ModelRouteResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveAgentSkillRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveModelCapabilityRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveModelCatalogRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveModelRouteRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.AssignSubscriptionRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.GrantCreditsRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.PlanResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.ProviderResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.SavePlanRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.SaveProviderRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.UserCreditsResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.UserSummaryResponseDTO;
import io.github.lnyocly.zhiying.cases.identity.IIdentityAdminCase;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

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
    private final ISubscriptionCase subscriptionService;
    private final ICreditCase creditService;
    private final IAgentSkillCatalogCase skillService;
    private final IModelCatalogAdminCase modelCatalogService;
    private final IIdentityAdminCase identityAdminService;

    @Autowired
    public AdminController(IProviderCase providerService,
                           ISubscriptionCase subscriptionService,
                           ICreditCase creditService,
                           IAgentSkillCatalogCase skillService,
                           IModelCatalogAdminCase modelCatalogService,
                           IIdentityAdminCase identityAdminService) {
        this.providerService = providerService;
        this.subscriptionService = subscriptionService;
        this.creditService = creditService;
        this.skillService = skillService;
        this.modelCatalogService = modelCatalogService;
        this.identityAdminService = identityAdminService;
    }

    /** Compatibility constructor for existing unit tests and small host integrations. */
    public AdminController(IProviderCase providerService,
                           ISubscriptionCase subscriptionService,
                           ICreditCase creditService) {
        this(providerService, subscriptionService, creditService, null, null, null);
    }

    // ---- users ----

    @GetMapping("/users")
    public List<UserSummaryResponseDTO> listUsers(@RequestParam(required = false) String q) {
        requireIdentityAdminService();
        return identityAdminService.listUsers(q);
    }

    // ---- providers ----

    @GetMapping("/providers")
    public List<ProviderResponseDTO> listProviders() {
        return providerService.listAllResponses();
    }

    @PostMapping("/providers")
    public Map<String, Object> saveProvider(@RequestBody SaveProviderRequestDTO request) {
        providerService.save(
                request.id(),
                request.platformCode(),
                request.displayName(),
                request.baseUrl(),
                request.apiKey(),
                request.credentialName(),
                request.credentialPurpose(),
                request.enabled() == null || request.enabled(),
                request.sortOrder() == null ? 0 : request.sortOrder()
        );
        return Map.of("ok", true);
    }

    @DeleteMapping("/providers/{id}")
    public Map<String, Object> deleteProvider(@PathVariable String id) {
        return Map.of("ok", providerService.delete(id));
    }

    // ---- model catalog, route and capability management ----

    @GetMapping("/models")
    public List<ModelDefinitionResponseDTO> listModels() {
        requireModelCatalogService();
        return modelCatalogService.listModels();
    }

    @PostMapping("/models")
    public ModelDefinitionResponseDTO saveModel(@RequestBody SaveModelCatalogRequestDTO request) {
        requireModelCatalogService();
        return modelCatalogService.saveModel(request);
    }

    @GetMapping("/models/{modelId}/routes")
    public List<ModelRouteResponseDTO> listModelRoutes(@PathVariable String modelId) {
        requireModelCatalogService();
        return modelCatalogService.listRoutes(modelId);
    }

    @PostMapping("/model-routes")
    public ModelRouteResponseDTO saveModelRoute(@RequestBody SaveModelRouteRequestDTO request) {
        requireModelCatalogService();
        return modelCatalogService.saveRoute(request);
    }

    @GetMapping("/models/{modelId}/capabilities")
    public List<ModelCapabilityResponseDTO> listModelCapabilities(@PathVariable String modelId) {
        requireModelCatalogService();
        return modelCatalogService.listCapabilities(modelId);
    }

    @PostMapping("/model-capabilities")
    public ModelCapabilityResponseDTO saveModelCapability(@RequestBody SaveModelCapabilityRequestDTO request) {
        requireModelCatalogService();
        return modelCatalogService.saveCapability(request);
    }

    // ---- plans ----

    @GetMapping("/plans")
    public List<PlanResponseDTO> listPlans() {
        return subscriptionService.listAllPlanResponses();
    }

    @PostMapping("/plans")
    public Map<String, Object> savePlan(@RequestBody SavePlanRequestDTO request) {
        subscriptionService.savePlan(request);
        return Map.of("ok", true);
    }

    // ---- credits ----

    @GetMapping("/users/{userId}/credits")
    public UserCreditsResponseDTO userCredits(@PathVariable String userId) {
        PlanResponseDTO plan = subscriptionService.userPlanResponse(userId);
        return new UserCreditsResponseDTO(userId, creditService.balance(userId), plan == null ? null : plan.name());
    }

    @PostMapping("/users/{userId}/credits/grant")
    public Map<String, Object> grantCredits(@PathVariable String userId,
                                             @RequestBody GrantCreditsRequestDTO request) {
        int amount = request.amount() == null ? 0 : request.amount();
        String note = request.note() == null ? "admin_grant" : request.note();
        creditService.grant(userId, amount, note);
        return Map.of("ok", true, "balance", creditService.balance(userId));
    }

    @PostMapping("/users/{userId}/subscription")
    public Map<String, Object> assignSubscription(@PathVariable String userId,
                                                   @RequestBody AssignSubscriptionRequestDTO request) {
        subscriptionService.assignPlan(userId, request.planId());
        // Grant monthly credits on assignment
        PlanResponseDTO plan = subscriptionService.findPlanResponse(request.planId());
        if (plan != null && plan.creditsMonthly() > 0) {
            creditService.grantMonthly(userId, plan.creditsMonthly(), plan.id());
        }
        return Map.of("ok", true);
    }

    // ---- Skills ----

    @GetMapping("/skills")
    public List<AgentSkillResponseDTO> listSkills() {
        return skillService == null ? List.of() : skillService.list();
    }

    @PostMapping("/skills")
    public AgentSkillResponseDTO saveSkill(@RequestBody SaveAgentSkillRequestDTO request) {
        requireSkillService();
        return skillService.save(request);
    }

    /** Skill IDs stay in JSON bodies; they are never placed in a browser/page URL. */
    @PostMapping("/skills/delete")
    public Map<String, Object> deleteSkill(@RequestBody DeleteAgentSkillRequestDTO request) {
        requireSkillService();
        return Map.of("ok", skillService.delete(request));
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
}
