package io.github.lnyocly.zhiying.domain.identity.model;

import java.util.List;

/**
 * discovery 文档里本设计用到的字段。issuer 必须与库里配置逐字相等（§3.4 第 1 条）。
 */
public record OidcProviderMetadata(
        String issuer,
        String authorizationEndpoint,
        String tokenEndpoint,
        String jwksUri,
        String userinfoEndpoint,
        List<String> signingAlgs
) {
}
