package io.github.lnyocly.zhiying.cases.identity;

import io.github.lnyocly.zhiying.api.identity.dto.UserSummaryResponseDTO;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Locale;

@Service
public class IdentityAdminCaseImpl implements IIdentityAdminCase {

    private final UserRepository users;

    public IdentityAdminCaseImpl(UserRepository users) {
        this.users = users;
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

    private static UserSummaryResponseDTO toSummary(UserEntity u) {
        return new UserSummaryResponseDTO(
                u.getId(), u.getEmail(), u.getDisplayName(), u.getRole(), u.getStatus(), u.getCreatedAt());
    }
}
