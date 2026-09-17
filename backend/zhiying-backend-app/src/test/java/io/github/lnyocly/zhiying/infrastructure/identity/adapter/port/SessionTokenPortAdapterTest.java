package io.github.lnyocly.zhiying.infrastructure.identity.adapter.port;

import cn.dev33.satoken.SaManager;
import cn.dev33.satoken.config.SaTokenConfig;
import cn.dev33.satoken.context.SaTokenContextForThreadLocal;
import cn.dev33.satoken.context.mock.SaRequestForMock;
import cn.dev33.satoken.context.mock.SaResponseForMock;
import cn.dev33.satoken.context.mock.SaStorageForMock;
import cn.dev33.satoken.context.mock.SaTokenContextMockUtil;
import cn.dev33.satoken.dao.SaTokenDaoDefaultImpl;
import cn.dev33.satoken.exception.NotLoginException;
import cn.dev33.satoken.exception.SaTokenException;
import cn.dev33.satoken.stp.StpUtil;
import cn.dev33.satoken.temp.SaTempUtil;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.SessionTokenPort;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * SessionTokenPortAdapter 的 token 生命周期回归：
 * refresh 换旧（旧 rt 重放 401）、logout 撤 access 会话（无 rt 也撤）。
 * 用 sa-token 官方 mock 上下文 + 内存 dao 跑真实现，不引入黑名单。
 */
class SessionTokenPortAdapterTest {

    private SessionTokenPortAdapter adapter;

    @BeforeEach
    void setUp() {
        // 与 application.yml 的 sa-token 段对齐的最小配置
        SaTokenConfig config = new SaTokenConfig();
        config.setTokenName("Authorization");
        config.setTokenPrefix("Bearer");
        config.setTimeout(900);
        config.setIsConcurrent(true);
        config.setIsShare(false);
        config.setTokenStyle("random-64");
        config.setIsLog(false);
        SaManager.setConfig(config);
        SaManager.setSaTokenDao(new SaTokenDaoDefaultImpl());
        SaManager.setSaTokenContext(new SaTokenContextForThreadLocal());
        adapter = new SessionTokenPortAdapter(604800);
    }

    @AfterEach
    void tearDown() {
        SaTokenContextMockUtil.clearContext();
    }

    @Test
    void refreshConsumesOldTokenAndRejectsReplay() {
        SessionTokenPort.TokenPair issued = inRequest(() -> adapter.create("usr_1"));

        SessionTokenPort.TokenPair rotated = inRequest(() -> adapter.refresh(issued.refreshToken()));

        assertEquals("usr_1", rotated.userId());
        assertNotEquals(issued.refreshToken(), rotated.refreshToken());
        assertNotEquals(issued.accessToken(), rotated.accessToken());

        // 旧 rt 已被消费：重放 → SaTokenException（ApiExceptionHandler 映射 401 auth_token_invalid）
        assertThrows(SaTokenException.class, () -> inRequest(() -> adapter.refresh(issued.refreshToken())));

        // 新 rt 可正常再刷新
        SessionTokenPort.TokenPair again = inRequest(() -> adapter.refresh(rotated.refreshToken()));
        assertEquals("usr_1", again.userId());
    }

    @Test
    void refreshRejectsUnknownOrBlankToken() {
        assertThrows(SaTokenException.class, () -> inRequest(() -> adapter.refresh("not-a-refresh-token")));
        assertThrows(SaTokenException.class, () -> inRequest(() -> adapter.refresh(null)));
    }

    @Test
    void logoutWithoutRefreshTokenStillRevokesAccessSession() {
        SessionTokenPort.TokenPair issued = inRequest(() -> adapter.create("usr_1"));

        // 无 rt 的 logout：请求仍带 Bearer access，撤 access 会话
        inRequestWithBearer(issued.accessToken(), () -> {
            adapter.logout(null);
            return null;
        });

        // 旧 access 已撤：再携带它 checkLogin → NotLoginException（/me → 401）
        assertNull(StpUtil.getLoginIdByToken(issued.accessToken()));
        assertThrows(NotLoginException.class,
                () -> inRequestWithBearer(issued.accessToken(), () -> {
                    StpUtil.checkLogin();
                    return null;
                }));
    }

    @Test
    void logoutWithRefreshTokenDeletesItAndRevokesAccess() {
        SessionTokenPort.TokenPair issued = inRequest(() -> adapter.create("usr_1"));

        inRequestWithBearer(issued.accessToken(), () -> {
            adapter.logout(issued.refreshToken());
            return null;
        });

        // rt 行已删：再 refresh 走 401；access 会话同步撤销
        assertNull(SaTempUtil.parseToken(issued.refreshToken()));
        assertNull(StpUtil.getLoginIdByToken(issued.accessToken()));
    }

    @Test
    void logoutWithoutAnyCredentialIsIdempotent() {
        assertDoesNotThrow(() -> inRequest(() -> {
            adapter.logout(null);
            return null;
        }));
        assertDoesNotThrow(() -> inRequest(() -> {
            adapter.logout("stale-refresh-token");
            return null;
        }));
    }

    /** 每次调用模拟一个独立请求（新 storage）；token 状态在全局 dao 中跨请求存续。 */
    private <T> T inRequest(Supplier<T> action) {
        return SaTokenContextMockUtil.setMockContext(action::get);
    }

    /** 模拟携带 Authorization: Bearer <access> 的请求。 */
    private <T> T inRequestWithBearer(String accessToken, Supplier<T> action) {
        SaRequestForMock request = new SaRequestForMock();
        request.headerMap.put("Authorization", "Bearer " + accessToken);
        SaManager.getSaTokenContext().setContext(request, new SaResponseForMock(), new SaStorageForMock());
        try {
            return action.get();
        } finally {
            SaTokenContextMockUtil.clearContext();
        }
    }
}
