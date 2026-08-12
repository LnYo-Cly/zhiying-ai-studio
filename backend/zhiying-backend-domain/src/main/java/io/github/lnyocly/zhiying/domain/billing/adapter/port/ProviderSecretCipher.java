package io.github.lnyocly.zhiying.domain.billing.adapter.port;

/** Port for encrypting provider credentials without leaking crypto details into the domain. */
public interface ProviderSecretCipher {

    String encrypt(String plaintext);

    String decrypt(String ciphertext);
}
