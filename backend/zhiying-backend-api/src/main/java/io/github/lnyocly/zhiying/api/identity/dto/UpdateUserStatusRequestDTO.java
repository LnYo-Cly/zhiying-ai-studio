package io.github.lnyocly.zhiying.api.identity.dto;

/** Admin: set identity_user.status (active / disabled / banned). */
public record UpdateUserStatusRequestDTO(String status) {
}
