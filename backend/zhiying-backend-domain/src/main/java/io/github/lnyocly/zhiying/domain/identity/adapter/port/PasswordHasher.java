package io.github.lnyocly.zhiying.domain.identity.adapter.port;

public interface PasswordHasher {
    String encode(CharSequence rawPassword);

    boolean matches(CharSequence rawPassword, String encodedPassword);
}
