package io.github.lnyocly.zhiying.trigger.http.catalog;

import io.github.lnyocly.zhiying.api.catalog.dto.CreativeCatalogItemDTO;
import io.github.lnyocly.zhiying.api.catalog.dto.CreativeCatalogPageDTO;
import io.github.lnyocly.zhiying.api.catalog.dto.CreativeCatalogUsageRequestDTO;
import io.github.lnyocly.zhiying.api.catalog.dto.SaveCreativeCatalogItemRequestDTO;
import io.github.lnyocly.zhiying.cases.catalog.ICreativeCatalogCase;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
public class CreativeCatalogController {
    private final ICreativeCatalogCase catalog;

    public CreativeCatalogController(ICreativeCatalogCase catalog) {
        this.catalog = catalog;
    }

    @GetMapping("/catalog/items")
    public CreativeCatalogPageDTO list(
            @RequestParam(required = false) String kind,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String tag,
            @RequestParam(defaultValue = "false") boolean mine,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "24") int pageSize
    ) {
        return catalog.list(kind, q, tag, mine, page, pageSize);
    }

    @GetMapping("/catalog/items/{id}")
    public CreativeCatalogItemDTO get(@PathVariable String id) {
        return catalog.get(id);
    }

    @GetMapping("/catalog/recent")
    public List<CreativeCatalogItemDTO> recent(
            @RequestParam(required = false) String kind,
            @RequestParam(defaultValue = "12") int limit
    ) {
        return catalog.recent(kind, limit);
    }

    @PostMapping("/catalog/items/{id}/favorites")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void favorite(@PathVariable String id) {
        catalog.favorite(id);
    }

    @DeleteMapping("/catalog/items/{id}/favorites")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unfavorite(@PathVariable String id) {
        catalog.unfavorite(id);
    }

    @PostMapping("/catalog/items/{id}/usage")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void usage(@PathVariable String id, @Valid @RequestBody CreativeCatalogUsageRequestDTO request) {
        catalog.reportUsage(id, request);
    }

    @PostMapping("/admin/catalog/items")
    public CreativeCatalogItemDTO adminSave(@Valid @RequestBody SaveCreativeCatalogItemRequestDTO request) {
        return catalog.adminSave(request);
    }

    @GetMapping("/catalog/items/mine")
    public CreativeCatalogPageDTO listMine(
            @RequestParam(required = false) String kind,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "24") int pageSize
    ) {
        return catalog.listMine(kind, page, pageSize);
    }

    @PostMapping("/catalog/items")
    public CreativeCatalogItemDTO createMine(@Valid @RequestBody SaveCreativeCatalogItemRequestDTO request) {
        return catalog.createMine(request);
    }

    @DeleteMapping("/catalog/items/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteMine(@PathVariable String id) {
        catalog.deleteMine(id);
    }
}
