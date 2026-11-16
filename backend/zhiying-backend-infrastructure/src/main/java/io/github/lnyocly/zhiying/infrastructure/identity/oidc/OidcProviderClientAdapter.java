package io.github.lnyocly.zhiying.infrastructure.identity.oidc;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.OidcProviderClient;
import io.github.lnyocly.zhiying.domain.identity.model.OidcProviderMetadata;
import io.github.lnyocly.zhiying.domain.identity.model.OidcTokenResponse;
import io.github.lnyocly.zhiying.domain.identity.model.OidcUnavailableException;
import io.github.lnyocly.zhiying.domain.identity.model.OidcUserInfo;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * discovery / token / userinfo 的出站实现，全部经 {@link OidcHttpClient} 守卫。
 * <p>token 端点响应体与 IdP 的 `error_description` 一律不写日志、不回显（§6.7）：
 * 失败只抛带 HTTP 状态码的异常。`client_id`/`client_secret` 只来自提供方行，请求参数不接受覆盖（§6.4）。
 * <p>PR1 固定用 `client_secret_post`；discovery 里 `token_endpoint_auth_methods_supported`
 * 只声明 `client_secret_basic` 的提供方需要 PR2 补 basic 认证。
 */
@Component
public class OidcProviderClientAdapter implements OidcProviderClient {

    private final OidcDiscoveryCache discovery;
    private final OidcHttpClient http;
    private final ObjectMapper mapper;

    public OidcProviderClientAdapter(OidcDiscoveryCache discovery, OidcHttpClient http, ObjectMapper mapper) {
        this.discovery = discovery;
        this.http = http;
        this.mapper = mapper;
    }

    @Override
    public OidcProviderMetadata metadata(String issuer) {
        return discovery.metadata(issuer);
    }

    @Override
    public OidcTokenResponse exchangeCode(String issuer, String clientId, String clientSecret,
                                          String code, String redirectUri, String codeVerifier) {
        Map<String, String> form = new LinkedHashMap<>();
        form.put("grant_type", "authorization_code");
        form.put("code", code);
        form.put("redirect_uri", redirectUri);
        form.put("client_id", clientId);
        form.put("code_verifier", codeVerifier);
        if (clientSecret != null && !clientSecret.isBlank()) {
            form.put("client_secret", clientSecret);
        }
        OidcHttpClient.Response response = http.postForm(discovery.metadata(issuer).tokenEndpoint(), form);
        if (response.status() != 200) {
            throw new OidcUnavailableException("token endpoint failed HTTP " + response.status());
        }
        JsonNode body = json(response.body());
        return new OidcTokenResponse(text(body, "id_token"), text(body, "access_token"));
    }

    @Override
    public OidcUserInfo userInfo(String issuer, String accessToken) {
        String endpoint = discovery.metadata(issuer).userinfoEndpoint();
        if (endpoint == null || endpoint.isBlank()) {
            throw new OidcUnavailableException("provider has no userinfo_endpoint");
        }
        OidcHttpClient.Response response = http.get(endpoint, Map.of("Authorization", "Bearer " + accessToken));
        if (response.status() != 200) {
            throw new OidcUnavailableException("userinfo failed HTTP " + response.status());
        }
        JsonNode body = json(response.body());
        return new OidcUserInfo(
                text(body, "sub"),
                text(body, "email"),
                body.hasNonNull("email_verified") ? body.get("email_verified").asBoolean() : null,
                text(body, "name"));
    }

    @Override
    public void invalidate(String issuer) {
        discovery.invalidate(issuer);
    }

    private JsonNode json(String body) {
        try {
            return mapper.readTree(body);
        } catch (Exception malformed) {
            throw new OidcUnavailableException("oidc response is not JSON", malformed);
        }
    }

    private static String text(JsonNode body, String field) {
        JsonNode node = body.get(field);
        return node == null || node.isNull() ? null : node.asText();
    }
}
