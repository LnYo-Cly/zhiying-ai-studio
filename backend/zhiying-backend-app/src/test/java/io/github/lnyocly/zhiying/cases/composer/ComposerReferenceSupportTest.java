package io.github.lnyocly.zhiying.cases.composer;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.github.lnyocly.zhiying.api.error.ComposerProblem;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerDraft;
import io.github.lnyocly.zhiying.domain.composer.model.ComposerReference;

class ComposerReferenceSupportTest {
    @Test
    void validateRejectsMissingSourceNode() {
        ComposerDraft draft = draft(List.of(new ComposerReference("r1", "", "image", "e1", "reference", 1, null)), Map.of());
        ComposerProblem problem = assertThrows(ComposerProblem.class, () -> ComposerReferenceSupport.validateReferences(draft));
        assertEquals("validation_error", problem.code());
    }

    @Test
    void autoLinkMatchesTitlesInPrompt() {
        ComposerDraft draft = draft(List.of(), Map.of(
                "autoLinkReferences", true,
                "workspaceNodes", List.of(
                        Map.of("id", "node_a", "title", "女主特写", "kind", "image"),
                        Map.of("id", "node_b", "title", "未提及", "kind", "video")
                )
        ));
        draft = new ComposerDraft(draft.schemaVersion(), draft.projectId(), draft.nodeId(), draft.nodeKind(),
                draft.modality(), draft.operation(), "请参考女主特写继续生成", draft.richText(), draft.references(),
                draft.modelId(), draft.parameters(), draft.clientRequestId());
        var linked = ComposerReferenceSupport.autoLinkReferences(draft);
        assertEquals(1, linked.size());
        assertEquals("node_a", linked.get(0).sourceNodeId());
    }

    @Test
    void enhancedPromptAppendsMarksAndCatalog() {
        ComposerDraft draft = draft(List.of(), Map.of(
                "stylePrompt", "cinematic grade",
                "marks", List.of(Map.of("referenceId", "r1", "x", 0.1, "y", 0.2, "w", 0.3, "h", 0.4))
        ));
        draft = new ComposerDraft(draft.schemaVersion(), draft.projectId(), draft.nodeId(), draft.nodeKind(),
                draft.modality(), draft.operation(), "主体", draft.richText(), draft.references(),
                draft.modelId(), draft.parameters(), draft.clientRequestId());
        String prompt = ComposerReferenceSupport.enhancedPrompt(draft);
        assertTrue(prompt.contains("cinematic grade"));
        assertTrue(prompt.contains("仅修改区域"));
    }

    private static ComposerDraft draft(List<ComposerReference> references, Map<String, Object> parameters) {
        return new ComposerDraft("1", "prj_1", "node_1", "image", "image", "generate", "hi", null,
                references, "model", parameters, "client_1");
    }
}
