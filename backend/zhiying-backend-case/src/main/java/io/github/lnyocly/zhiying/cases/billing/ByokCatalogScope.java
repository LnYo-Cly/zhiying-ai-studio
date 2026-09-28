package io.github.lnyocly.zhiying.cases.billing;

import java.util.Map;
import java.util.Set;

/**
 * BYOK 目录域判定（dec_5AD7D15A9C4FE2480CC132C191 派生覆盖语义）。
 *
 * <p>resolver 逐渠道叠加用户凭据：enabled 凭据覆盖该渠道所属平台后走用户密钥，
 * 未覆盖渠道仍走平台密钥。若只按「目录行平台被覆盖」打 user 域并免积分，
 * 跨平台路由模型会经未覆盖渠道回落到平台密钥——0 积分白嫖平台算力。
 *
 * <p>因此判据是全或无：模型全部 enabled 路由平台都被该用户启用凭据覆盖才属
 * 用户域（catalogScope=user、creditCost=null、不冻结积分）；任一可服务渠道
 * 不在覆盖内即官方域——宁可按平台价计费（多收方向），不可泄漏平台算力。
 * 无 enabled 路由的模型恒为官方域（legacy/env 兜底渠道不在凭据覆盖语义内）。
 */
public final class ByokCatalogScope {

    public static final String USER_SCOPE = "user";

    private ByokCatalogScope() {
    }

    public static boolean userScoped(String modelId, Map<String, Set<String>> routePlatforms,
                                     Set<String> coveredPlatforms) {
        return servingCovered(modelId, routePlatforms, coveredPlatforms);
    }

    /**
     * 常驻判据（凭据存在性）：模型全部 enabled 路由平台都被该用户已配置凭据行
     * （含停用行）覆盖，条目即常驻归入「我的模型」。credentialReady=false 时
     * 选择面禁用并引导设置页；提交路径硬拒绝，不静默回落平台凭据。
     */
    public static boolean resident(String modelId, Map<String, Set<String>> routePlatforms,
                                   Set<String> configuredPlatforms) {
        return servingCovered(modelId, routePlatforms, configuredPlatforms);
    }

    private static boolean servingCovered(String modelId, Map<String, Set<String>> routePlatforms,
                                          Set<String> platforms) {
        if (modelId == null || platforms == null || platforms.isEmpty()) return false;
        Set<String> serving = routePlatforms == null ? null : routePlatforms.get(modelId);
        return serving != null && !serving.isEmpty() && platforms.containsAll(serving);
    }
}
