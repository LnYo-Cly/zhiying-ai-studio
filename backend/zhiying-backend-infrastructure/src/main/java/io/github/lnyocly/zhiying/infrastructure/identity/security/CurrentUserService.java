package io.github.lnyocly.zhiying.infrastructure.identity.security;

import cn.dev33.satoken.stp.StpUtil;
import org.springframework.stereotype.Service;

@Service
public class CurrentUserService {

    public String userId() {
        return StpUtil.getLoginIdAsString();
    }
}
