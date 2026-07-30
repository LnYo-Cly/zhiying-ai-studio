package io.github.lnyocly.zhiying.billing.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.zhiying.billing.application.CreditService;
import io.github.lnyocly.zhiying.billing.application.ProviderService;
import io.github.lnyocly.zhiying.billing.application.SubscriptionService;
import io.github.lnyocly.zhiying.billing.persistence.ProviderRow;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AdminControllerTest {

    @Test
    void providerListNeverSerializesCredentialCiphertext() throws Exception {
        ProviderRow row = new ProviderRow();
        row.setId("chatfire");
        row.setDisplayName("Chatfire");
        row.setBaseUrl("https://provider.example/v1");
        row.setApiKeyCipher("opaque-cipher");
        row.setEnabled(true);
        ProviderService providers = mock(ProviderService.class);
        when(providers.listAll()).thenReturn(List.of(row));

        String json = new ObjectMapper().writeValueAsString(new AdminController(
                providers, mock(SubscriptionService.class), mock(CreditService.class)
        ).listProviders());

        assertTrue(json.contains("\"apiKeyConfigured\":true"));
        assertFalse(json.contains("apiKeyCipher"));
        assertFalse(json.contains("opaque-cipher"));
    }
}
