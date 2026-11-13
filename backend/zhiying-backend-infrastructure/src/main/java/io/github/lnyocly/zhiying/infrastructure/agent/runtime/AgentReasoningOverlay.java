package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.Agent;
import io.github.lnyocly.ai4j.agent.AgentContext;
import io.github.lnyocly.ai4j.agent.AgentSession;
import io.github.lnyocly.ai4j.agent.compact.CompactPolicy;
import io.github.lnyocly.ai4j.agent.session.AgentSessionMetadata;
import io.github.lnyocly.ai4j.agent.session.AgentSessionSnapshot;
import io.github.lnyocly.ai4j.agent.session.AgentSessionStore;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentRuntimePort;
import io.github.lnyocly.zhiying.domain.agent.model.ReasoningCapability;
import io.github.lnyocly.zhiying.domain.agent.model.ThinkingLevel;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Per-turn context overlay for reasoning. The configured Agent is reused by route;
 * only the session context changes, so memory and listener wiring stay untouched.
 */
final class AgentReasoningOverlay {
    private static final Logger LOG = LoggerFactory.getLogger(AgentReasoningOverlay.class);
    private static final Pattern PARAMETER_HINT = Pattern.compile(
            "reasoning|thinking|unknown parameter|unrecognized", Pattern.CASE_INSENSITIVE);
    private static final Pattern BAD_REQUEST = Pattern.compile(
            "\\b400\\b|bad request", Pattern.CASE_INSENSITIVE);

    private AgentReasoningOverlay() {
    }

    record ReasoningSetting(ThinkingLevel level, ReasoningCapability.Dialect dialect, Integer budgetTokens) {
    }

    static ReasoningCapability capability(String metadataJson, ObjectMapper json) {
        if (metadataJson == null || metadataJson.isBlank()) {
            return null;
        }
        try {
            Map<String, Object> metadata = json.readValue(metadataJson, new TypeReference<>() { });
            return ReasoningCapability.fromMetadata(metadata);
        } catch (Exception exception) {
            return null;
        }
    }

    static int maxOutputTokens(String metadataJson, ObjectMapper json) {
        ReasoningCapability capability = capability(metadataJson, json);
        return capability == null ? 1024 : capability.maxOutputTokensFloor();
    }

    static ReasoningSetting resolve(ReasoningCapability capability, ThinkingLevel requested) {
        if (capability == null || !capability.supported()) {
            return null;
        }
        ThinkingLevel level = capability.effectiveLevel(requested);
        if (level == ThinkingLevel.OFF) {
            return null;
        }
        Integer budget = capability.budgetFor(level);
        if (capability.dialect() == ReasoningCapability.Dialect.ANTHROPIC_THINKING && budget == null) {
            return null;
        }
        return new ReasoningSetting(level, capability.dialect(), budget);
    }

    /** Build only the reasoning fields on top of the existing context. */
    static AgentContext overlay(AgentContext base, ReasoningSetting setting) {
        if (setting == null) {
            return base;
        }
        AgentContext.AgentContextBuilder builder = base.toBuilder();
        if (setting.dialect() == ReasoningCapability.Dialect.OPENAI_REASONING_EFFORT) {
            Map<String, Object> extra = copyExtra(base);
            if (extra != null) {
                extra.remove("thinking");
            }
            return builder.reasoning(setting.level().wireValue())
                    .extraBody(extra == null || extra.isEmpty() ? null : extra)
                    .build();
        }
        Map<String, Object> extra = copyExtra(base);
        if (extra == null) {
            extra = new LinkedHashMap<>();
        }
        Map<String, Object> thinking = new LinkedHashMap<>();
        thinking.put("type", "enabled");
        thinking.put("budget_tokens", setting.budgetTokens());
        extra.put("thinking", thinking);
        return builder.reasoning(null).extraBody(extra).build();
    }

    /**
     * Y3-PR2: attach the per-turn compaction policy. This overlay is the one place that already
     * rebuilds a per-turn {@link AgentContext} from the route-shared base, and compaction needs the
     * turn's session identity (audit row) plus its token baseline; a build-time policy on the shared
     * Agent could not tell one session from another.
     */
    static AgentContext withCompaction(AgentContext base, CompactPolicy compaction) {
        return compaction == null ? base : base.toBuilder().compactPolicy(compaction).build();
    }

    /**
     * Open the ai4j session with the per-turn overlay. The bootstrap snapshot keeps the
     * host-owned ai4j session id; {@code newSessionWithContext} would mint a random id and
     * break the next turn's snapshot lookup.
     */
    static AgentSession open(Agent agent, AgentSessionStore sessionStore,
                             AgentRuntimePort.ChatRequest request, boolean requireExisting,
                             ReasoningSetting setting, CompactPolicy compaction) {
        AgentSessionSnapshot existing = sessionStore.load(request.ai4jSessionId());
        if (requireExisting && existing == null) {
            throw new IllegalStateException(
                    "durable ai4j session missing for recovery: " + request.ai4jSessionId());
        }
        AgentContext overlay = withCompaction(overlay(agent.getContext(), setting), compaction);
        AgentSession session;
        if (existing != null) {
            session = agent.newSession(existing, overlay);
        } else {
            Map<String, Object> attrs = new LinkedHashMap<>();
            attrs.put("userId", request.userId());
            attrs.put("workspaceId", request.workspaceId());
            attrs.put("sessionId", request.sessionId());
            attrs.put("modelId", request.modelId());
            attrs.put("providerId", request.providerId());
            attrs.put("protocol", request.protocol());
            long now = System.currentTimeMillis();
            AgentSessionMetadata metadata =
                    new AgentSessionMetadata(request.ai4jSessionId(), now, now, attrs);
            AgentSessionSnapshot bootstrap = new AgentSessionSnapshot(metadata, null, null);
            session = agent.newSession(bootstrap, overlay);
        }
        Object owner = session.getMetadata("userId");
        if (owner != null && !request.userId().equals(String.valueOf(owner))) {
            throw new IllegalStateException("ai4j session owner mismatch");
        }
        session.putMetadata("userId", request.userId());
        session.putMetadata("workspaceId", request.workspaceId());
        return session;
    }

    static boolean isReasoningParameterRejection(Throwable failure) {
        String message = messageChain(failure);
        return !message.isEmpty()
                && BAD_REQUEST.matcher(message).find()
                && PARAMETER_HINT.matcher(message).find();
    }

    /**
     * The current harness adapter cannot rebuild the ai4j session after the 400 has
     * escaped; log an admin-searchable warning and let this turn fail visibly.
     */
    static void warnRejectedParameter(Throwable failure, StudioHarnessSliceSupport.LiveSlice slice) {
        if (slice == null || slice.reasoning() == null || !isReasoningParameterRejection(failure)) {
            return;
        }
        LOG.warn("agent reasoning parameter rejected by upstream: modelId={} dialect={} level={} error={}",
                slice.request().modelId(), slice.reasoning().dialect(),
                slice.reasoning().level(), failure.getMessage());
    }

    private static Map<String, Object> copyExtra(AgentContext base) {
        return base.getExtraBody() == null ? null : new LinkedHashMap<>(base.getExtraBody());
    }

    private static String messageChain(Throwable failure) {
        StringBuilder message = new StringBuilder();
        Throwable current = failure;
        int depth = 0;
        while (current != null && depth < 8) {
            if (current.getMessage() != null) {
                message.append(current.getMessage()).append(' ');
            }
            current = current.getCause();
            depth++;
        }
        return message.toString();
    }
}
