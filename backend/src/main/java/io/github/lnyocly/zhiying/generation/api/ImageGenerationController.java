package io.github.lnyocly.zhiying.generation.api;

import io.github.lnyocly.zhiying.generation.application.ImageGenerationAdapter;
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

    private final ImageGenerationAdapter adapter;

    public ImageGenerationController(ImageGenerationAdapter adapter) {
        this.adapter = adapter;
    }

    @PostMapping
    public ResponseEntity<ImageGenerationResponse> generate(@Valid @RequestBody ImageGenerationRequest request) {
        if (!adapter.isConfigured()) {
            return ResponseEntity.status(503).build();
        }

        int n = request.n() == null ? 1 : request.n();
        String size = request.size() == null || request.size().isBlank() ? "1024x1024" : request.size();

        try {
            List<String> urls = adapter.generate(request.model(), request.prompt(), size, n);
            List<ImageGenerationResponse.ImageItem> images = urls.stream()
                    .map(ImageGenerationResponse.ImageItem::new)
                    .toList();
            return ResponseEntity.ok(new ImageGenerationResponse(images, request.model(), request.prompt()));
        } catch (Exception ex) {
            log.warn("image generation failed for model={}: {}", request.model(), ex.toString());
            return ResponseEntity.internalServerError().build();
        }
    }

    @PostMapping("/edit")
    public ResponseEntity<ImageGenerationResponse> edit(@Valid @RequestBody ImageEditRequest request) {
        if (!adapter.isChatfireConfigured()) {
            return ResponseEntity.status(503).build();
        }

        String size = request.size() == null || request.size().isBlank() ? "1024x1024" : request.size();

        try {
            String url = adapter.edit(request.model(), request.prompt(), request.image(), size);
            List<ImageGenerationResponse.ImageItem> images =
                    List.of(new ImageGenerationResponse.ImageItem(url));
            return ResponseEntity.ok(new ImageGenerationResponse(images, request.model(), request.prompt()));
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
            String size
    ) {
    }
}
