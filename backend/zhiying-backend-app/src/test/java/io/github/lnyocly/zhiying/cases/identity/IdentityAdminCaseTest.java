package io.github.lnyocly.zhiying.cases.identity;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.api.identity.dto.UserSummaryResponseDTO;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.SessionTokenPort;
import io.github.lnyocly.zhiying.domain.identity.adapter.repository.UserRepository;
import io.github.lnyocly.zhiying.domain.identity.model.entity.UserEntity;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class IdentityAdminCaseTest {

    private final MapUsers users = new MapUsers();
    private final RecordingTokens tokens = new RecordingTokens();
    private String actorId = "admin_1";
    private IdentityAdminCaseImpl service;

    @BeforeEach
    void setUp() {
        users.put(user("admin_1", "a@x.com", "admin", "active"));
        users.put(user("user_1", "u@x.com", "user", "active"));
        tokens.kicked.clear();
        service = new IdentityAdminCaseImpl(users, () -> actorId, tokens);
    }

    @Test
    void updateRoleAndStatus() {
        UserSummaryResponseDTO role = service.updateRole("user_1", "staff");
        assertEquals("staff", role.role());
        UserSummaryResponseDTO status = service.updateStatus("user_1", "disabled");
        assertEquals("disabled", status.status());
        assertEquals("staff", users.findById("user_1").getRole());
        assertTrue(tokens.kicked.contains("user_1"));
    }

    @Test
    void kickoutAndRefuseSelf() {
        service.kickout("user_1");
        assertTrue(tokens.kicked.contains("user_1"));
        assertThrows(ApiProblem.class, () -> service.kickout("admin_1"));
    }

    @Test
    void refuseSelfChangeAndInvalidValues() {
        assertThrows(ApiProblem.class, () -> service.updateRole("admin_1", "user"));
        assertThrows(ApiProblem.class, () -> service.updateStatus("user_1", "nope"));
        assertThrows(ApiProblem.class, () -> service.updateRole("missing", "admin"));
    }

    @Test
    void listUsersFilters() {
        List<UserSummaryResponseDTO> hit = service.listUsers("u@");
        assertEquals(1, hit.size());
        assertEquals("user_1", hit.get(0).id());
    }

    private static UserEntity user(String id, String email, String role, String status) {
        Instant now = Instant.parse("2026-01-01T00:00:00Z");
        return new UserEntity(id, email, email.toLowerCase(), email, status, role, now, now);
    }

    private static final class RecordingTokens implements SessionTokenPort {
        final List<String> kicked = new ArrayList<>();
        @Override public TokenPair create(String userId) { return null; }
        @Override public TokenPair refresh(String refreshToken) { return null; }
        @Override public void logout(String refreshToken) { }
        @Override public void kickout(String userId) { kicked.add(userId); }
    }

    private static final class MapUsers implements UserRepository {
        private final Map<String, UserEntity> byId = new HashMap<>();

        void put(UserEntity user) {
            byId.put(user.getId(), user);
        }

        @Override public UserEntity findById(String id) { return byId.get(id); }
        @Override public UserEntity findByEmailNormalized(String emailNormalized) { return null; }
        @Override public String findRoleById(String id) { UserEntity u = byId.get(id); return u == null ? null : u.getRole(); }
        @Override public List<String> listActiveIds() { return List.of(); }
        @Override public List<UserEntity> findAll() { return List.copyOf(byId.values()); }
        @Override public int insert(UserEntity user) { byId.put(user.getId(), user); return 1; }
        @Override public int updateStatus(String id, String status, Instant updatedAt) {
            UserEntity u = byId.get(id); u.setStatus(status); u.setUpdatedAt(updatedAt); return 1;
        }
        @Override public int updateRole(String id, String role, Instant updatedAt) {
            UserEntity u = byId.get(id); u.setRole(role); u.setUpdatedAt(updatedAt); return 1;
        }
    }
}
