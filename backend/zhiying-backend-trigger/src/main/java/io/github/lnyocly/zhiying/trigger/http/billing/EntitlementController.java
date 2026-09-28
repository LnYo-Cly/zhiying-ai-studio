package io.github.lnyocly.zhiying.trigger.http.billing;

import io.github.lnyocly.zhiying.api.billing.dto.EntitlementsResponseDTO;
import io.github.lnyocly.zhiying.cases.billing.IEntitlementCase;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * GET /api/v1/me/entitlements —— 当前登录用户 plan→feature 旗标（契约 entitlements-v1），
 * 前端据此隐藏/禁用未开放功能入口；权威拒绝仍在各写端点（entitlement_denied）。
 */
@RestController
@RequestMapping("/api/v1/me/entitlements")
public class EntitlementController {

    private final IEntitlementCase entitlements;

    public EntitlementController(IEntitlementCase entitlements) {
        this.entitlements = entitlements;
    }

    @GetMapping
    public EntitlementsResponseDTO current() {
        return entitlements.resolveEntitlements();
    }
}
