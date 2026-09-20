package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.ProviderCredentialTestResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.SaveUserProviderCredentialRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.TestProviderCredentialRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.UserProviderCredentialResponseDTO;

import java.util.List;

/** User-level BYOK: per-user provider credentials scoped to (owner, platform). */
public interface IUserProviderCredentialCase {

    /** Every enabled platform joined with the caller's credential state. */
    List<UserProviderCredentialResponseDTO> listCredentials();

    /** Create or replace the caller's credential for {@code request.platformCode()}. */
    UserProviderCredentialResponseDTO save(SaveUserProviderCredentialRequestDTO request);

    /**
     * Probe connectivity for the caller's credential on {@code platformCode}. The request
     * may carry a not-yet-saved apiKey/baseUrl to test before saving; blank fields fall
     * back to the stored credential, then to the channel default base_url.
     */
    ProviderCredentialTestResponseDTO test(String platformCode, TestProviderCredentialRequestDTO request);

    boolean delete(String platformCode);
}
