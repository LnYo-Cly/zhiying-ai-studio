package io.github.lnyocly.zhiying.api.billing.dto;

public record SaveProviderRequestDTO(
        String id,
        String platformCode,
        String displayName,
        String baseUrl,
        String apiKey,
        String credentialName,
        String credentialPurpose,
        Boolean enabled,
        Integer sortOrder,
        String channelName
) {
    /** 兼容旧客户端（无 channelName）。 */
    public SaveProviderRequestDTO(String id, String platformCode, String displayName, String baseUrl,
                                  String apiKey, String credentialName, String credentialPurpose,
                                  Boolean enabled, Integer sortOrder) {
        this(id, platformCode, displayName, baseUrl, apiKey, credentialName, credentialPurpose,
                enabled, sortOrder, id);
    }
}
