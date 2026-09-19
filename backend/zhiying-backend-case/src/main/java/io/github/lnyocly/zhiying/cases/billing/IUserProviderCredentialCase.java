package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.billing.dto.SaveUserProviderCredentialRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.UserProviderCredentialResponseDTO;

import java.util.List;

/** User-level BYOK: per-user provider credentials scoped to (owner, platform). */
public interface IUserProviderCredentialCase {

    /** Every enabled platform joined with the caller's credential state. */
    List<UserProviderCredentialResponseDTO> listCredentials();

    /** Create or replace the caller's credential for {@code request.platformCode()}. */
    UserProviderCredentialResponseDTO save(SaveUserProviderCredentialRequestDTO request);

    boolean delete(String platformCode);
}
