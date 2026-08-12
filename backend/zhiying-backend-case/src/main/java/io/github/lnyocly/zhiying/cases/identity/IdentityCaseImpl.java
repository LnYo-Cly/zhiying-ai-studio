package io.github.lnyocly.zhiying.cases.identity;

import io.github.lnyocly.zhiying.domain.identity.adapter.port.CurrentUserPort;
import org.springframework.stereotype.Service;

@Service
public class IdentityCaseImpl implements IIdentityCase {
    private final CurrentUserPort currentUser;

    public IdentityCaseImpl(CurrentUserPort currentUser) {
        this.currentUser = currentUser;
    }

    @Override
    public String currentUserId() {
        return currentUser.userId();
    }
}
