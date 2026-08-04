package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.ProviderRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.ProviderEntity;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;

class ProviderServiceTest {

    @Test
    void blankKeyKeepsExistingCiphertext() {
        ProviderRepository mapper = mock(ProviderRepository.class);
        ProviderSecretCipher crypto = mock(ProviderSecretCipher.class);
        ProviderEntity existing = new ProviderEntity();
        existing.setApiKeyCipher("existing-cipher");
        when(mapper.findById("chatfire")).thenReturn(existing);

        new ProviderCaseImpl(mapper, crypto).save(
                "chatfire", "Chatfire", "https://provider.example/v1", "", true, 0
        );

        verify(crypto, never()).encrypt(anyString());
        verify(mapper).upsert(
                eq("chatfire"), eq("Chatfire"), eq("https://provider.example/v1"),
                eq("existing-cipher"), eq(true), eq(0), any()
        );
    }

    @Test
    void blankKeyForNewProviderIsRejected() {
        ProviderRepository mapper = mock(ProviderRepository.class);
        ProviderSecretCipher crypto = mock(ProviderSecretCipher.class);

        ApiProblem problem = assertThrows(ApiProblem.class, () -> new ProviderCaseImpl(mapper, crypto).save(
                "new-provider", "New Provider", "https://provider.example/v1", "", true, 0
        ));

        assertEquals("provider_api_key_required", problem.code());
        verify(mapper).findById("new-provider");
        verifyNoMoreInteractions(mapper);
        verifyNoInteractions(crypto);
    }

    @Test
    void providedKeyReplacesCiphertext() {
        ProviderRepository mapper = mock(ProviderRepository.class);
        ProviderSecretCipher crypto = mock(ProviderSecretCipher.class);
        when(crypto.encrypt("replacement")).thenReturn("replacement-cipher");

        new ProviderCaseImpl(mapper, crypto).save(
                "chatfire", "Chatfire", "https://provider.example/v1", "replacement", true, 1
        );

        verify(crypto).encrypt("replacement");
        verify(mapper).upsert(
                eq("chatfire"), eq("Chatfire"), eq("https://provider.example/v1"),
                eq("replacement-cipher"), eq(true), eq(1), any()
        );
    }
}
