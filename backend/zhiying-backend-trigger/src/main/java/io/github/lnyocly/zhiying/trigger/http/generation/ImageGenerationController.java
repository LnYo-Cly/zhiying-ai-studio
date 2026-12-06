package io.github.lnyocly.zhiying.trigger.http.generation;

import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.cases.generation.IImageGenerationCase;
import io.github.lnyocly.zhiying.api.generation.dto.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/generation/images")
public class ImageGenerationController {

    private static final Logger log = LoggerFactory.getLogger(ImageGenerationController.class);

    private final IImageGenerationCase adapter;

    public ImageGenerationController(IImageGenerationCase adapter) {
        this.adapter = adapter;
    }

    @PostMapping
    public ResponseEntity<ImageGenerationResponseDTO> generate(@Valid @RequestBody ImageGenerationRequestDTO request) {
        if (!adapter.isConfigured()) {
            return ResponseEntity.status(503).build();
        }

        int n = request.n() == null ? 1 : request.n();
        String size = request.size() == null || request.size().isBlank() ? "1024x1024" : request.size();

        try {
            List<ImageGenerationResponseDTO.ImageItem> images =
                    adapter.generate(request.projectId(), request.model(), request.prompt(), size, n).stream()
                            .map(stored -> new ImageGenerationResponseDTO.ImageItem(stored.storageUri()))
                            .toList();
            return ResponseEntity.ok(new ImageGenerationResponseDTO(images, request.model(), request.prompt()));
        } catch (ApiProblem problem) {
            throw problem;
        } catch (Exception ex) {
            log.warn("image generation failed for model={}: {}", request.model(), ex.toString());
            return ResponseEntity.internalServerError().build();
        }
    }

    @PostMapping("/edit")
    public ResponseEntity<ImageGenerationResponseDTO> edit(@Valid @RequestBody ImageEditRequest request) {
        if (!adapter.isEditConfigured()) {
            return ResponseEntity.status(503).build();
        }

        String size = request.size() == null || request.size().isBlank() ? "1024x1024" : request.size();

        try {
            String url = adapter.edit(request.projectId(), request.model(), request.prompt(), java.util.List.of(request.image()), null, size, 1, null)
                    .get(0).storageUri();
            List<ImageGenerationResponseDTO.ImageItem> images =
                    List.of(new ImageGenerationResponseDTO.ImageItem(url));
            return ResponseEntity.ok(new ImageGenerationResponseDTO(images, request.model(), request.prompt()));
        } catch (ApiProblem problem) {
            throw problem;
        } catch (Exception ex) {
            log.warn("image edit failed for model={}: {}", request.model(), ex.toString());
            return ResponseEntity.internalServerError().build();
        }
    }

    /** Request body for the image edit (image-to-image) endpoint. */
    public record ImageEditRequest(
            @NotBlank String model,
            @NotBlank String prompt,
            @NotBlank String image,
            String size,
            /** Optional owning project; results are stored under it when present. */
            String projectId
    ) {
    }
}
