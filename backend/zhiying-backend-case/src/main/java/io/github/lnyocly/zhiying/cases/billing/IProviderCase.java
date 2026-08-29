package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.ProviderResponseDTO;

import java.util.List;

public interface IProviderCase {
    List<ProviderResponseDTO> listAllResponses();

    void save(String id, String platformCode, String displayName, String baseUrl, String apiKey,
              String credentialName, String credentialPurpose, boolean enabled, int sortOrder);

    void save(String id, String platformCode, String displayName, String baseUrl, String apiKey,
              String credentialName, String credentialPurpose, boolean enabled, int sortOrder,
              String channelName);

    boolean delete(String id);

    void invalidateCache();
}
