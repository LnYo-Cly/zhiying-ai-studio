package io.github.lnyocly.zhiying.cases.identity;

import io.github.lnyocly.zhiying.api.identity.dto.UserSummaryResponseDTO;

import java.util.List;

/** Admin operations over the identity user table. */
public interface IIdentityAdminCase {

    /**
     * All users (newest first), optionally filtered by a case-insensitive substring matched
     * against email or id. A null/blank {@code q} returns the full list.
     */
    List<UserSummaryResponseDTO> listUsers(String q);

    /** Set status to active / disabled / banned. Refuses self-change. */
    UserSummaryResponseDTO updateStatus(String userId, String status);

    /** Set role to user / staff / admin. Refuses self-change. */
    UserSummaryResponseDTO updateRole(String userId, String role);

    /** Force-logout all sessions for the user. Refuses self-kick. */
    void kickout(String userId);
}
