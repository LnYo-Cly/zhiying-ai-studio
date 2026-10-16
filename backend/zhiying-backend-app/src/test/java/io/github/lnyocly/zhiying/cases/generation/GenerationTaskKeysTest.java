package io.github.lnyocly.zhiying.cases.generation;

import io.github.lnyocly.zhiying.domain.generation.model.GenerationTaskKeys;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** Origin/intent derivation from the idempotency-key vocabulary. */
class GenerationTaskKeysTest {

    @Test
    void derivesOrigin() {
        assertEquals("agent", GenerationTaskKeys.originOf("agent_ses_1:w_1"));
        assertEquals("agent", GenerationTaskKeys.originOf("agent_ep3:ses_1:w_1"));
        assertEquals("replay", GenerationTaskKeys.originOf("replay_agent_ses_1:w_1"));
        assertEquals("api", GenerationTaskKeys.originOf("user-key"));
        assertEquals("api", GenerationTaskKeys.originOf(null));
    }

    @Test
    void stripsIntentKey() {
        assertEquals("ses_1:w_1", GenerationTaskKeys.intentKeyOf("agent_ses_1:w_1"));
        assertEquals("ep3:ses_1:w_1", GenerationTaskKeys.intentKeyOf("agent_ep3:ses_1:w_1"));
        assertEquals("agent_ep3:ses_1:w_1", GenerationTaskKeys.intentKeyOf("replay_agent_ep3:ses_1:w_1"));
        assertNull(GenerationTaskKeys.intentKeyOf("user-key"));
        assertNull(GenerationTaskKeys.intentKeyOf(null));
    }
}
