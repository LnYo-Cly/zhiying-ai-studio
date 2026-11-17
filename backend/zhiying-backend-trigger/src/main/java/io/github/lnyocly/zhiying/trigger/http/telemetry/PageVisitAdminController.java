package io.github.lnyocly.zhiying.trigger.http.telemetry;

import io.github.lnyocly.zhiying.api.operations.dto.PageVisitSummaryResponseDTO;
import io.github.lnyocly.zhiying.cases.operations.IPageVisitCase;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 管理端匿名访问统计。Auth enforced on /api/v1/admin/** by SaTokenSecurityConfig
 * (admin/staff only), same guard level as /api/v1/admin/usage.
 */
@RestController
@RequestMapping("/api/v1/admin/telemetry")
@RequiredArgsConstructor
public class PageVisitAdminController {

    private final IPageVisitCase pageVisits;

    @GetMapping("/page-views")
    public PageVisitSummaryResponseDTO pageViews(@RequestParam(defaultValue = "14") int days) {
        return pageVisits.summary(days);
    }
}
