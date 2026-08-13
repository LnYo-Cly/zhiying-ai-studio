package io.github.lnyocly.zhiying.cases.identity;

import io.github.lnyocly.zhiying.api.identity.dto.UserSummaryResponseDTO;

import java.util.List;

/** Read-only admin operations over the identity user table. */
public interface IIdentityAdminCase {

    /**
     * All users (newest first), optionally filtered by a case-insensitive substring matched
     * against email or id. A null/blank {@code q} returns the full list.
     */
    List<UserSummaryResponseDTO> listUsers(String q);
}
