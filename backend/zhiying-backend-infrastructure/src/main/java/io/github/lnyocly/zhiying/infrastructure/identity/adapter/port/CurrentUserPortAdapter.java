package io.github.lnyocly.zhiying.infrastructure.identity.adapter.port;

import cn.dev33.satoken.stp.StpUtil;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import org.springframework.stereotype.Component;

@Component
public class CurrentUserPortAdapter implements CurrentUserPort {
    public String userId() { return StpUtil.getLoginIdAsString(); }

    @Override
    public boolean authenticated() { return StpUtil.isLogin(); }
}
