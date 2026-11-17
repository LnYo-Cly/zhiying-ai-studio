package io.github.lnyocly.zhiying.trigger.http.telemetry;

import cn.dev33.satoken.annotation.SaIgnore;
import io.github.lnyocly.zhiying.api.operations.dto.PageViewRequestDTO;
import io.github.lnyocly.zhiying.cases.operations.IPageVisitCase;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * 公开匿名页面访问上报：免登录、只接收白名单路由分组、只累加日计数。
 * 不读取也不落库任何请求头、IP、Cookie 或用户身份。
 */
@RestController
@RequestMapping("/api/v1/public/telemetry")
@RequiredArgsConstructor
public class PageVisitTelemetryController {

    private final IPageVisitCase pageVisits;

    @PostMapping("/page-view")
    @SaIgnore
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void pageView(@RequestBody(required = false) PageViewRequestDTO request) {
        pageVisits.record(request == null ? null : request.routeGroup());
    }
}
