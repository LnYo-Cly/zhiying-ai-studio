package io.github.lnyocly.zhiying.trigger.http.agent;

import io.github.lnyocly.zhiying.api.agent.dto.EpisodeTaskResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.EpisodeVerdictRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SerialFanOutRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SerialTasksResponseDTO;
import io.github.lnyocly.zhiying.cases.agent.serial.ISerialTaskCase;
import io.github.lnyocly.zhiying.cases.identity.IIdentityCase;
import io.github.lnyocly.zhiying.cases.operations.IAuditLogCase;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** Admin view over serial/episode tasks. Auth on /api/v1/admin/**. */
@RestController
@RequestMapping("/api/v1/admin/serial-tasks")
@RequiredArgsConstructor
public class SerialTaskAdminController {

    private final ISerialTaskCase serialTasks;
    private final IAuditLogCase auditLogCase;
    private final IIdentityCase identityCase;

    @GetMapping
    public SerialTasksResponseDTO episodes(@RequestParam String projectId) {
        return serialTasks.listEpisodes(projectId);
    }

    /** Season fan-out: create the episode tasks (idempotent) and return the aggregate. */
    @PostMapping("/fan-out")
    public SerialTasksResponseDTO fanOut(@RequestBody SerialFanOutRequestDTO request) {
        SerialTasksResponseDTO season = serialTasks.fanOut(
                request.projectId(), request.season(), request.episodes(), "admin:" + request.projectId());
        auditLogCase.record(identityCase.currentUserId(), "admin.serial_task.fan_out",
                request.projectId(), "ok",
                Map.of("episodes", request.episodes() == null ? 0 : request.episodes().size()));
        return season;
    }

    @PostMapping("/episodes/{episodeTaskId}/verdict")
    public EpisodeTaskResponseDTO verdict(@PathVariable String episodeTaskId,
                                           @RequestBody EpisodeVerdictRequestDTO request) {
        EpisodeTaskResponseDTO episode = serialTasks.verdict(
                episodeTaskId, request.approved(), request.note());
        auditLogCase.record(identityCase.currentUserId(), "admin.serial_task.verdict",
                episodeTaskId, request.approved() ? "approved" : "rejected",
                request.note() == null ? Map.of() : Map.of("note", request.note()));
        return episode;
    }
}
