package io.github.lnyocly.zhiying.trigger.http.identity;

import io.github.lnyocly.zhiying.api.identity.dto.OidcProviderRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.OidcProviderResponseDTO;
import io.github.lnyocly.zhiying.cases.identity.oidc.OidcProviderAdminCaseImpl;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 管理端身份提供方配置（设计 §5.1）。全部落在 `/api/v1/admin/**` 下，
 * 自动继承 staff/admin 角色要求；`client_secret` 只进不出。
 */
@RestController
@RequestMapping("/api/v1/admin/oidc-providers")
public class AdminOidcProviderController {

    private final OidcProviderAdminCaseImpl providerCase;

    public AdminOidcProviderController(OidcProviderAdminCaseImpl providerCase) {
        this.providerCase = providerCase;
    }

    @GetMapping
    public List<OidcProviderResponseDTO> list() {
        return providerCase.list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public OidcProviderResponseDTO create(@RequestBody OidcProviderRequestDTO request) {
        return providerCase.create(request);
    }

    @PutMapping("/{id}")
    public OidcProviderResponseDTO update(@PathVariable String id, @RequestBody OidcProviderRequestDTO request) {
        return providerCase.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String id) {
        providerCase.delete(id);
    }
}
