package io.github.lnyocly.zhiying.trigger.http.billing;

import io.github.lnyocly.zhiying.api.billing.dto.ProviderCredentialTestResponseDTO;
import io.github.lnyocly.zhiying.api.billing.dto.SaveUserProviderCredentialRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.TestProviderCredentialRequestDTO;
import io.github.lnyocly.zhiying.api.billing.dto.UserProviderCredentialResponseDTO;
import io.github.lnyocly.zhiying.cases.billing.IUserProviderCredentialCase;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** User-level BYOK: the caller manages their own provider credentials, secrets masked. */
@RestController
@RequestMapping("/api/v1/me/provider-credentials")
public class ProviderCredentialController {

    private final IUserProviderCredentialCase credentials;

    public ProviderCredentialController(IUserProviderCredentialCase credentials) {
        this.credentials = credentials;
    }

    @GetMapping
    public List<UserProviderCredentialResponseDTO> list() {
        return credentials.listCredentials();
    }

    @PutMapping("/{platformCode}")
    public UserProviderCredentialResponseDTO save(@PathVariable String platformCode,
                                                  @RequestBody SaveUserProviderCredentialRequestDTO request) {
        return credentials.save(new SaveUserProviderCredentialRequestDTO(
                platformCode,
                request == null ? null : request.apiKey(),
                request == null ? null : request.baseUrl(),
                request == null ? null : request.enabled()));
    }

    @PostMapping("/{platformCode}/test")
    public ProviderCredentialTestResponseDTO test(@PathVariable String platformCode,
                                                  @RequestBody(required = false) TestProviderCredentialRequestDTO request) {
        return credentials.test(platformCode, request);
    }

    @DeleteMapping("/{platformCode}")
    public void delete(@PathVariable String platformCode) {
        credentials.delete(platformCode);
    }
}
