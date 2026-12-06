package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentSkillResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.DeleteAgentSkillRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveAgentSkillRequestDTO;
import io.github.lnyocly.zhiying.api.error.ApiProblem;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.SkillCatalogPort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class AgentSkillCatalogCaseImpl implements IAgentSkillCatalogCase {
    private static final int MAX_CONTENT_BYTES = 48_000;
    private static final int MAX_CONTENT_CHARS = 12_000;
    private static final String RUNTIME_NAME = "^[a-z0-9][a-z0-9._-]{0,127}$";

    private final SkillCatalogPort catalog;

    public AgentSkillCatalogCaseImpl(SkillCatalogPort catalog) {
        this.catalog = catalog;
    }

    @Override
    public List<AgentSkillResponseDTO> list() {
        return catalog.listDefinitions().stream().map(this::toResponse).toList();
    }

    @Override
    public AgentSkillResponseDTO save(SaveAgentSkillRequestDTO request) {
        if (request == null) throw badRequest("请求体不能为空");
        String runtimeName = required(request.runtimeName(), "runtimeName").toLowerCase(Locale.ROOT);
        if (!runtimeName.matches(RUNTIME_NAME)) {
            throw badRequest("runtimeName 只能包含小写字母、数字、点、下划线和连字符");
        }
        SkillCatalogPort.SkillDefinition existing = find(request.id());
        String content = request.content() == null || request.content().isBlank()
                ? existing == null ? null : existing.content() : request.content();
        content = required(content, "content");
        validateContent(content);

        String id = request.id() == null || request.id().isBlank()
                ? "skill_" + UUID.randomUUID().toString().replace("-", "") : request.id().trim();
        SkillCatalogPort.SkillDefinition skill = new SkillCatalogPort.SkillDefinition(
                id,
                runtimeName,
                defaultText(request.displayName(), runtimeName),
                defaultText(request.description(), ""),
                blankToNull(request.iconAssetId()),
                defaultText(request.category(), "通用"),
                nonNegative(request.priceCredits(), 0),
                request.enabled() == null || request.enabled(),
                request.disableModelInvocation() != null && request.disableModelInvocation(),
                nonNegative(request.sortOrder(), 0),
                content
        );
        catalog.save(skill);
        return toResponse(skill);
    }

    @Override
    public boolean delete(DeleteAgentSkillRequestDTO request) {
        if (request == null) throw badRequest("请求体不能为空");
        String id = required(request.id(), "id");
        return catalog.delete(id);
    }

    private SkillCatalogPort.SkillDefinition find(String id) {
        if (id == null || id.isBlank()) return null;
        return catalog.listDefinitions().stream()
                .filter(skill -> id.trim().equals(skill.publicId()))
                .findFirst().orElse(null);
    }

    private void validateContent(String content) {
        if (content.getBytes(StandardCharsets.UTF_8).length > MAX_CONTENT_BYTES
                || content.length() > MAX_CONTENT_CHARS) {
            throw badRequest("content 超过 AI4J Skill 限制（48000 bytes / 12000 chars）");
        }
    }

    private AgentSkillResponseDTO toResponse(SkillCatalogPort.SkillDefinition skill) {
        return new AgentSkillResponseDTO(skill.publicId(), skill.runtimeName(), skill.displayName(),
                skill.description(), skill.iconAssetId(), skill.category(), skill.priceCredits(),
                skill.available(), skill.disableModelInvocation(), skill.sortOrder(), skill.content());
    }

    private static String required(String value, String name) {
        if (value == null || value.isBlank()) throw badRequest(name + " 不能为空");
        return value.trim();
    }

    private static String defaultText(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value.trim();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static int nonNegative(Integer value, int fallback) {
        int result = value == null ? fallback : value;
        if (result < 0) throw badRequest("数值不能为负数");
        return result;
    }

    private static ApiProblem badRequest(String message) {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_SKILL", message, false);
    }
}
