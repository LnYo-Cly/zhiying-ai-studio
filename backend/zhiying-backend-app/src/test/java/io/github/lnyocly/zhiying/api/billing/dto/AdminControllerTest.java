package io.github.lnyocly.zhiying.api.billing.dto;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.api.billing.dto.ProviderResponseDTO;
import io.github.lnyocly.zhiying.cases.billing.CreditCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.ProviderCaseImpl;
import io.github.lnyocly.zhiying.cases.billing.SubscriptionCaseImpl;
import io.github.lnyocly.zhiying.trigger.http.billing.AdminController;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AdminControllerTest {

    @Test
    void providerListNeverSerializesCredentialCiphertext() throws Exception {
        ProviderCaseImpl providers = mock(ProviderCaseImpl.class);
        when(providers.listAllResponses()).thenReturn(List.of(new ProviderResponseDTO(
                "chatfire", "Chatfire", "https://provider.example/v1", true, true, 0)));

        String json = new ObjectMapper().writeValueAsString(new AdminController(
                providers, mock(SubscriptionCaseImpl.class), mock(CreditCaseImpl.class)
        ).listProviders());

        assertTrue(json.contains("\"apiKeyConfigured\":true"));
        assertFalse(json.contains("apiKeyCipher"));
        assertFalse(json.contains("opaque-cipher"));
    }
}
