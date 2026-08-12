package io.github.lnyocly.zhiying.domain.identity.adapter.port;

public interface CurrentUserPort {
    String userId();

    default boolean authenticated() {
        return true;
    }
}
