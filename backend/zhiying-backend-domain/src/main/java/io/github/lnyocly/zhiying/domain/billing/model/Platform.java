package io.github.lnyocly.zhiying.domain.billing.model;

/** Provider platform (e.g. chatfire, suno) that credentials attach to. */
public record Platform(
        String platformCode,
        String displayName,
        String protocol,
        boolean enabled
) {
}
