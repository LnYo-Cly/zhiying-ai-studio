package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AgentSkillResponseDTO;
import io.github.lnyocly.zhiying.api.agent.dto.DeleteAgentSkillRequestDTO;
import io.github.lnyocly.zhiying.api.agent.dto.SaveAgentSkillRequestDTO;

import java.util.List;

public interface IAgentSkillCatalogCase {
    List<AgentSkillResponseDTO> list();

    AgentSkillResponseDTO save(SaveAgentSkillRequestDTO request);

    boolean delete(DeleteAgentSkillRequestDTO request);
}
