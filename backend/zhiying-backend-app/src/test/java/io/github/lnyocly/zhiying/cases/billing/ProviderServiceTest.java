package io.github.lnyocly.zhiying.cases.billing;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.billing.adapter.port.ProviderSecretCipher;
import io.github.lnyocly.zhiying.domain.billing.adapter.repository.ProviderRepository;
import io.github.lnyocly.zhiying.domain.billing.model.entity.ProviderEntity;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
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
        when(mapper.upsert(anyString(), anyString(), anyString(), anyString(), anyString(),
                eq(true), eq(0), any())).thenReturn(1);

        new ProviderCaseImpl(mapper, crypto).save(
                "chatfire", "openai", "Chatfire", "https://provider.example/v1", "",
                "default", "text", true, 0
        );

        verify(crypto, never()).encrypt(anyString());
        verify(mapper).upsert(
                eq("chatfire"), eq("openai"), eq("Chatfire"), eq("https://provider.example/v1"),
                eq("chatfire"), eq(true), eq(0), any()
        );
        verify(mapper, never()).upsertCredential(anyString(), anyString(), anyString(), anyString(),
                eq(true), eq(0), any());
    }

    @Test
    void blankKeyForNewProviderIsRejected() {
        ProviderRepository mapper = mock(ProviderRepository.class);
        ProviderSecretCipher crypto = mock(ProviderSecretCipher.class);

        ApiProblem problem = assertThrows(ApiProblem.class, () -> new ProviderCaseImpl(mapper, crypto).save(
                "new-provider", "openai", "New Provider", "https://provider.example/v1", "",
                "default", "general", true, 0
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
        when(mapper.upsert(anyString(), anyString(), anyString(), anyString(), anyString(),
                eq(true), eq(1), any())).thenReturn(1);

        new ProviderCaseImpl(mapper, crypto).save(
                "chatfire", "openai", "Chatfire", "https://provider.example/v1", "replacement",
                "text-primary", "text", true, 1
        );

        verify(crypto).encrypt("replacement");
        verify(mapper).upsert(
                eq("chatfire"), eq("openai"), eq("Chatfire"), eq("https://provider.example/v1"),
                eq("chatfire"), eq(true), eq(1), any()
        );
        verify(mapper).upsertCredential(
                eq("chatfire"), eq("text-primary"), eq("text"), eq("replacement-cipher"),
                eq(true), eq(1), any()
        );
    }

    @Test
    void concurrentRefreshAfterTtlExpiryNeverReturnsNullAndQueriesDbOnce() throws Exception {
        ProviderRepository mapper = mock(ProviderRepository.class);
        ProviderSecretCipher crypto = mock(ProviderSecretCipher.class);
        AtomicLong now = new AtomicLong(100_000L);
        AtomicInteger dbLoads = new AtomicInteger();
        CountDownLatch enteredSecondLoad = new CountDownLatch(1);
        CountDownLatch releaseSecondLoad = new CountDownLatch(1);
        when(crypto.decrypt("cipher-v1")).thenReturn("key-v1");
        when(crypto.decrypt("cipher-v2")).thenReturn("key-v2");
        when(mapper.listEnabled()).thenAnswer(invocation -> {
            int call = dbLoads.incrementAndGet();
            if (call == 1) {
                return List.of(provider("chatfire", "https://v1.example", "cipher-v1"));
            }
            enteredSecondLoad.countDown();
            releaseSecondLoad.await(3, TimeUnit.SECONDS);
            return List.of(provider("chatfire", "https://v2.example", "cipher-v2"));
        });

        ProviderCaseImpl service = new ProviderCaseImpl(mapper, crypto, now::get);
        ProviderCaseImpl.ResolvedProvider initial = service.resolve("chatfire");
        assertNotNull(initial);
        assertEquals("key-v1", initial.apiKey());

        // Expire TTL and fire 8 concurrent virtual-thread readers simultaneously
        now.addAndGet(ProviderCaseImpl.CACHE_TTL_MS + 1);
        int readers = 8;
        CountDownLatch startGate = new CountDownLatch(1);
        List<Future<ProviderCaseImpl.ResolvedProvider>> futures = new ArrayList<>();
        try (ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < readers; i++) {
                futures.add(pool.submit(() -> {
                    startGate.await(3, TimeUnit.SECONDS);
                    return service.resolve("chatfire");
                }));
            }
            startGate.countDown();
            assertTrue(enteredSecondLoad.await(3, TimeUnit.SECONDS));
            releaseSecondLoad.countDown();
            for (Future<ProviderCaseImpl.ResolvedProvider> future : futures) {
                ProviderCaseImpl.ResolvedProvider resolved = future.get(3, TimeUnit.SECONDS);
                assertNotNull(resolved, "concurrent reader must never observe an empty cache window");
                assertEquals("key-v2", resolved.apiKey());
            }
        }
        assertEquals(2, dbLoads.get(), "TTL rollover under concurrent load must only query DB once");
    }

    @Test
    void transientDbFailurePreservesLastKnownGoodCacheAndAllowsImmediateRetry() {
        ProviderRepository mapper = mock(ProviderRepository.class);
        ProviderSecretCipher crypto = mock(ProviderSecretCipher.class);
        AtomicLong now = new AtomicLong(100_000L);
        when(crypto.decrypt("cipher-v1")).thenReturn("key-v1");
        when(crypto.decrypt("cipher-v2")).thenReturn("key-v2");
        when(mapper.listEnabled())
                .thenReturn(List.of(provider("chatfire", "https://v1.example", "cipher-v1")))
                .thenThrow(new RuntimeException("transient db error"))
                .thenReturn(List.of(provider("chatfire", "https://v2.example", "cipher-v2")));

        ProviderCaseImpl service = new ProviderCaseImpl(mapper, crypto, now::get);
        assertEquals("key-v1", service.resolve("chatfire").apiKey());

        // TTL expires, DB fails transiently -> last-known-good snapshot is preserved
        now.addAndGet(ProviderCaseImpl.CACHE_TTL_MS + 1);
        ProviderCaseImpl.ResolvedProvider fallback = service.resolve("chatfire");
        assertNotNull(fallback);
        assertEquals("key-v1", fallback.apiKey());

        // Next call (without waiting another 30s) immediately retries and loads key-v2
        ProviderCaseImpl.ResolvedProvider recovered = service.resolve("chatfire");
        assertNotNull(recovered);
        assertEquals("key-v2", recovered.apiKey());
        verify(mapper, times(3)).listEnabled();
    }

    @Test
    void coldStartDbFailureDoesNotPoisonCacheFor30Seconds() {
        ProviderRepository mapper = mock(ProviderRepository.class);
        ProviderSecretCipher crypto = mock(ProviderSecretCipher.class);
        AtomicLong now = new AtomicLong(100_000L);
        when(crypto.decrypt("cipher-v1")).thenReturn("key-v1");
        when(mapper.listEnabled())
                .thenThrow(new RuntimeException("startup db error"))
                .thenReturn(List.of(provider("chatfire", "https://v1.example", "cipher-v1")));

        ProviderCaseImpl service = new ProviderCaseImpl(mapper, crypto, now::get);
        assertNull(service.resolve("chatfire"));

        // Immediate retry (same timestamp) succeeds instead of being poisoned for 30s
        ProviderCaseImpl.ResolvedProvider recovered = service.resolve("chatfire");
        assertNotNull(recovered);
        assertEquals("key-v1", recovered.apiKey());
    }

    @Test
    void invalidateDuringInFlightRefreshDoesNotPublishStaleCredentials() throws Exception {
        ProviderRepository mapper = mock(ProviderRepository.class);
        ProviderSecretCipher crypto = mock(ProviderSecretCipher.class);
        AtomicLong now = new AtomicLong(100_000L);
        AtomicReference<String> dbCipher = new AtomicReference<>("cipher-old");
        CountDownLatch firstLoadEntered = new CountDownLatch(1);
        CountDownLatch releaseFirstLoad = new CountDownLatch(1);
        AtomicInteger calls = new AtomicInteger();
        when(crypto.decrypt("cipher-old")).thenReturn("key-old");
        when(crypto.decrypt("cipher-new")).thenReturn("key-new");
        when(mapper.listEnabled()).thenAnswer(invocation -> {
            int n = calls.incrementAndGet();
            String cipher = dbCipher.get();
            if (n == 1) {
                firstLoadEntered.countDown();
                releaseFirstLoad.await(3, TimeUnit.SECONDS);
            }
            return List.of(provider("chatfire", "https://provider.example", cipher));
        });

        ProviderCaseImpl service = new ProviderCaseImpl(mapper, crypto, now::get);
        try (ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor()) {
            Future<ProviderCaseImpl.ResolvedProvider> reader = pool.submit(() -> service.resolve("chatfire"));
            assertTrue(firstLoadEntered.await(3, TimeUnit.SECONDS));

            // Admin rotates credential and invalidates cache while initial DB load is still in flight
            dbCipher.set("cipher-new");
            service.invalidateCache();
            releaseFirstLoad.countDown();

            ProviderCaseImpl.ResolvedProvider firstResult = reader.get(3, TimeUnit.SECONDS);
            assertNotNull(firstResult);
            assertEquals("key-new", firstResult.apiKey());
            assertEquals("key-new", service.resolve("chatfire").apiKey());
        }
    }

    private static ProviderEntity provider(String id, String baseUrl, String cipher) {
        ProviderEntity entity = new ProviderEntity();
        entity.setId(id);
        entity.setBaseUrl(baseUrl);
        entity.setApiKeyCipher(cipher);
        entity.setEnabled(true);
        return entity;
    }
}
