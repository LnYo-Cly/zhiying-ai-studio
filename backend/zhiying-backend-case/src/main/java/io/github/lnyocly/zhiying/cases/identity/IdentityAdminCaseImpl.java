package io.github.lnyocly.zhiying.cases.identity;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.identity.dto.UserSummaryResponseDTO;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.SessionTokenPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Locale;
import java.util.List;
import java.util.Set;

@Service
public class IdentityAdminCaseImpl implements IIdentityAdminCase {

    private static final Set<String> STATUSES = Set.of("active", "disabled", "banned");
    private static final Set<String> ROLES = Set.of("user", "staff", "admin");

    private final UserRepository users;
    private final CurrentUserPort currentUser;
    private final SessionTokenPort tokens;

    public IdentityAdminCaseImpl(UserRepository users, CurrentUserPort currentUser, SessionTokenPort tokens) {
        this.users = users;
        this.currentUser = currentUser;
        this.tokens = tokens;
    }

    @Override
    public List<UserSummaryResponseDTO> listUsers(String q) {
        List<UserEntity> all = users.findAll();
        // ponytail: in-memory filter over the full user table — fine while it stays small;
        // move to a SQL ILIKE + LIMIT when the user count grows past ~10k rows.
        String needle = q == null ? null : q.toLowerCase(Locale.ROOT);
        return all.stream()
                .filter(u -> needle == null || needle.isBlank()
                        || (u.getEmail() != null && u.getEmail().toLowerCase(Locale.ROOT).contains(needle))
                        || (u.getId() != null && u.getId().toLowerCase(Locale.ROOT).contains(needle)))
                .map(IdentityAdminCaseImpl::toSummary)
                .toList();
    }

    @Override
    public UserSummaryResponseDTO updateStatus(String userId, String status) {
        String normalized = normalize(status);
        if (!STATUSES.contains(normalized)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_STATUS",
                    "status must be one of active/disabled/banned", false);
        }
        UserEntity target = requireTarget(userId);
        refuseSelf(target.getId());
        Instant now = Instant.now();
        users.updateStatus(target.getId(), normalized, now);
        target.setStatus(normalized);
        target.setUpdatedAt(now);
        // 停用/封禁同时踢下线，避免旧 token 继续访问。
        if (!"active".equals(normalized) && tokens != null) {
            tokens.kickout(target.getId());
        }
        return toSummary(target);
    }

    @Override
    public UserSummaryResponseDTO updateRole(String userId, String role) {
        String normalized = normalize(role);
        if (!ROLES.contains(normalized)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_ROLE",
                    "role must be one of user/staff/admin", false);
        }
        UserEntity target = requireTarget(userId);
        refuseSelf(target.getId());
        Instant now = Instant.now();
        users.updateRole(target.getId(), normalized, now);
        target.setRole(normalized);
        target.setUpdatedAt(now);
        return toSummary(target);
    }

    @Override
    public void kickout(String userId) {
        UserEntity target = requireTarget(userId);
        refuseSelf(target.getId());
        if (tokens == null) {
            throw new ApiProblem(HttpStatus.SERVICE_UNAVAILABLE, "KICKOUT_UNAVAILABLE",
                    "session kickout is unavailable", false);
        }
        tokens.kickout(target.getId());
    }

    private UserEntity requireTarget(String userId) {
        if (userId == null || userId.isBlank()) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_USER", "userId required", false);
        }
        UserEntity user = users.findById(userId.trim());
        if (user == null) {
            throw new ApiProblem(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "user not found", false);
        }
        return user;
    }

    private void refuseSelf(String targetId) {
        String actor = currentUser == null ? null : currentUser.userId();
        if (actor != null && actor.equals(targetId)) {
            throw new ApiProblem(HttpStatus.BAD_REQUEST, "SELF_CHANGE_FORBIDDEN",
                    "cannot change your own role/status", false);
        }
    }

    private static String normalize(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }

    private static UserSummaryResponseDTO toSummary(UserEntity u) {
        return new UserSummaryResponseDTO(
                u.getId(), u.getEmail(), u.getDisplayName(), u.getRole(), u.getStatus(), u.getCreatedAt());
    }
}
