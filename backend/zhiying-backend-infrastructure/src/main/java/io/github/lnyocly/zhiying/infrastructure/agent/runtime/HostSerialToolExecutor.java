package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.lnyocly.ai4j.agent.tool.AgentToolCall;
import io.github.lnyocly.ai4j.harness.HarnessExecutionContext;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SerialTaskPort;
import io.github.lnyocly.zhiying.domain.agent.model.AgentTurnContext;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Season tools (P2): fan out the episode task tree and read season progress.
 * Extracted from {@link HostStudioToolExecutor} to keep that class under the
 * source-size gate; both are the same host tool surface.
 */
class HostSerialToolExecutor {

    private final ObjectMapper objectMapper;
    private final SerialTaskPort serialTasks;

    HostSerialToolExecutor(ObjectMapper objectMapper, SerialTaskPort serialTasks) {
        this.objectMapper = objectMapper;
        this.serialTasks = serialTasks;
    }

    static List<Object> toolSpecs() {
        List<Object> tools = new ArrayList<>();
        tools.add(HostStudioToolExecutor.tool(HostStudioToolExecutor.SERIAL_FAN_OUT,
                "Create the season's episode tasks in one call (idempotent): declare the season requirement/plan "
                        + "and every episode the user wants to produce, then drive them one by one. Creating tasks "
                        + "costs nothing and never touches the canvas; re-declaring an existing episode keeps its "
                        + "state and only refreshes the supplied title/brief.",
                Map.of(
                        "season", HostStudioToolExecutor.prop("object", "Optional season plan object "
                                + "{title?:string, requirement:string, plan?:string, episodeCount?:int}. The requirement "
                                + "is the user's original one-sentence ask (verbatim); plan is the season brief "
                                + "(genre/style/characters/aspect/shot duration) that later episodes must follow. "
                                + "Re-declaring refreshes the supplied fields."),
                        "episodes", HostStudioToolExecutor.prop("array", "Array of "
                                + "{index:int>=1, title?:string, brief?:string}, at most 60. Index is the episode "
                                + "number in the season; title is e.g. \"第1集 天台重逢\"; brief is the one-line story "
                                + "of that episode and is what a later session reads back to continue it.")
                ),
                List.of("episodes")));
        tools.add(HostStudioToolExecutor.tool(HostStudioToolExecutor.SERIAL_STATUS,
                "Read the season progress: season title/requirement/plan, episode count, done count, current "
                        + "episode (lowest unfinished) and per-episode title/brief/progress. Always call it when "
                        + "resuming a season or an episode, before deciding what to work on.",
                Map.of(),
                List.of()));
        return tools;
    }

    String execute(AgentToolCall call) throws Exception {
        if (serialTasks == null) {
            return objectMapper.writeValueAsString(Map.of(
                    "ok", false, "error", "season tools are not available in this runtime"));
        }
        return HostStudioToolExecutor.SERIAL_FAN_OUT.equals(call.getName())
                ? serialFanOut(call) : serialStatus();
    }

    /**
     * Season fan-out: create the episode tasks the user planned. No approval gate
     * (creating empty tasks has no cost and no canvas side effect); the host still
     * owns attribution, so re-declaring an episode keeps its existing state.
     */
    private String serialFanOut(AgentToolCall call) throws Exception {
        AgentTurnContext ctx = requireCtx();
        Map<String, Object> args = readArgs(call.getArguments());
        Object raw = args.get("episodes");
        if (!(raw instanceof List<?> list) || list.isEmpty()) {
            return objectMapper.writeValueAsString(Map.of(
                    "ok", false, "error", "episodes array is required and must not be empty"));
        }
        List<Map<String, Object>> episodes = new ArrayList<>();
        for (Object item : list) {
            if (!(item instanceof Map<?, ?> map)) {
                return objectMapper.writeValueAsString(Map.of(
                        "ok", false, "error", "episodes entries must be objects {index, title?}"));
            }
            Map<String, Object> episode = new LinkedHashMap<>();
            map.forEach((key, value) -> episode.put(String.valueOf(key), value));
            episodes.add(episode);
        }
        Object rawSeason = args.get("season");
        Map<String, Object> season = null;
        if (rawSeason instanceof Map<?, ?> map) {
            Map<String, Object> parsed = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                parsed.put(String.valueOf(entry.getKey()), entry.getValue());
            }
            season = parsed;
        } else if (rawSeason != null) {
            return objectMapper.writeValueAsString(Map.of(
                    "ok", false, "error", "season must be an object {title?, requirement, plan?, episodeCount?}"));
        }
        HarnessExecutionContext harness = StudioHarnessRuntime.get();
        Map<String, Object> progress = serialTasks.fanOutEpisodes(ctx.getWorkspaceId(), season, episodes,
                harness == null ? null : harness.getScopeKey());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.putAll(progress);
        out.put("message", "Episode tasks are ready. Work the current episode, then re-read serial_status.");
        return objectMapper.writeValueAsString(out);
    }

    private String serialStatus() throws Exception {
        Map<String, Object> progress = serialTasks.seasonProgress(requireCtx().getWorkspaceId());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.putAll(progress);
        return objectMapper.writeValueAsString(out);
    }

    private static AgentTurnContext requireCtx() {
        AgentTurnContext ctx = AgentTurnContext.get();
        if (ctx == null) {
            throw new IllegalStateException("AgentTurnContext missing");
        }
        return ctx;
    }

    private Map<String, Object> readArgs(String raw) {
        try {
            return objectMapper.readValue(raw == null ? "{}" : raw, new TypeReference<>() {
            });
        } catch (Exception ex) {
            return Map.of();
        }
    }
}
