package io.github.lnyocly.zhiying.trigger.http.generation;

import io.github.lnyocly.zhiying.cases.generation.IGenerationTaskCase;
import io.github.lnyocly.zhiying.api.generation.dto.*;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;

@RestController
@RequestMapping("/api/v1/generation-tasks")
public class GenerationTaskController {

    private final IGenerationTaskCase service;

    public GenerationTaskController(IGenerationTaskCase service) {
        this.service = service;
    }

    @PostMapping
    public ResponseEntity<GenerationTaskResponseDTO> create(
            @Valid @RequestBody GenerationRequestDTO request,
            @RequestHeader(value = "Idempotency-Key", required = false) String headerKey
    ) {
        GenerationTaskResponseDTO response = service.create(request, headerKey);
        return ResponseEntity.accepted()
                .location(URI.create("/api/v1/generation-tasks/" + response.taskId()))
                .body(response);
    }

    @GetMapping("/{taskId}")
    public GenerationTaskResponseDTO get(@PathVariable String taskId) {
        return service.get(taskId);
    }
}
