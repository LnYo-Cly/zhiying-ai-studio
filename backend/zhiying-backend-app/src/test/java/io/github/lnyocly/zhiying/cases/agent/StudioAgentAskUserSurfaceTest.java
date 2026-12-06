package io.github.lnyocly.zhiying.cases.agent;

import io.github.lnyocly.zhiying.api.agent.dto.AskUserAnswerRequestDTO;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** ask_user 问卷面：Map 选择项拆 label/value；答案回显携带 value；存量 Java-dump 兼容。 */
class StudioAgentAskUserSurfaceTest {

    @Test
    @SuppressWarnings("unchecked")
    void normalizeQuestionsSplitsLabelValuePairs() {
        // executor 归一化产出 [{label,value}] 对；TurnRunner 必须拆成 options[{id,label,value}]。
        List<Map<String, Object>> out = AgentAskUserQuestions.normalize(Map.of(
                "questions", List.of(Map.of(
                        "question", "用哪个视频模型？",
                        "choices", List.of(
                                Map.of("label", "Seedance 2.0（电影感）", "value", "seedance-2.0"),
                                Map.of("label", "Veo 3.1（写实）", "value", "veo-3.1"))))));
        Map<String, Object> question = out.get(0);
        List<Map<String, String>> options = (List<Map<String, String>>) question.get("options");
        assertEquals(2, options.size());
        assertEquals("opt_0", options.get(0).get("id"));
        assertEquals("Seedance 2.0（电影感）", options.get(0).get("label"));
        assertEquals("seedance-2.0", options.get(0).get("value"));
        assertEquals("Veo 3.1（写实）", options.get(1).get("label"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void normalizeQuestionsKeepsPlainStringsAndValueOnlyMaps() {
        List<Map<String, Object>> out = AgentAskUserQuestions.normalize(Map.of(
                "questions", List.of(Map.of(
                        "question", "想验证什么？",
                        "choices", List.of("画布操作", Map.of("value", "生成任务"))))));
        List<Map<String, String>> options = (List<Map<String, String>>) out.get(0).get("options");
        assertEquals("画布操作", options.get(0).get("label"));
        assertNull(options.get(0).get("value"), "label=value 不落冗余 value");
        assertEquals("生成任务", options.get(1).get("label"));
        assertNull(options.get(1).get("value"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void normalizeQuestionsToleratesRawMapChoices() {
        // 防御：信封外任何路径漏进 {label,value} 原始 Map 也不得落成 {label=..., value=...} 裸串。
        List<Map<String, Object>> out = AgentAskUserQuestions.normalize(Map.of(
                "questions", List.of(Map.of(
                        "question", "你说的「场景卡」具体指哪种节点？",
                        "choices", List.of(Map.of("label", "其实是某张图片节点", "value", "image"))))));
        List<Map<String, String>> options = (List<Map<String, String>>) out.get(0).get("options");
        assertEquals("其实是某张图片节点", options.get(0).get("label"));
        assertEquals("image", options.get(0).get("value"));
    }

    @Test
    void packAnswerEchoesLabelWithMachineValue() {
        // value≠label 时回显「label（value）」——模型拿到自设计 token，用户看到可读文本。
        List<Map<String, Object>> questions = List.of(Map.of(
                "id", "q_0",
                "question", "用哪个视频模型？",
                "options", List.of(Map.of("id", "opt_0", "label", "Seedance 2.0（电影感）", "value", "seedance-2.0"))));
        var answers = List.of(new AskUserAnswerRequestDTO.AnswerItem("q_0", List.of("opt_0"), null));
        var packed = StudioAgentAskUserSupport.packAnswer(
                new AskUserAnswerRequestDTO(null, null, answers), answers, questions);
        assertEquals("用哪个视频模型？：Seedance 2.0（电影感）（seedance-2.0）", packed.getValue());
    }

    @Test
    void packAnswerUnwrapsLegacyJavaDumpLabels() {
        // 存量行 label 被烧成 {label=X, value=Y} Java dump：回显拆出 X 并携带 Y。
        List<Map<String, Object>> questions = List.of(Map.of(
                "id", "q_0",
                "question", "你说的「场景卡」具体指哪种节点？",
                "options", List.of(
                        Map.of("id", "opt_0", "label", "{label=其实是某张图片节点, value=image}"),
                        Map.of("id", "opt_1", "label", "{value=画布操作（添加节点）}"))));
        var answers = List.of(new AskUserAnswerRequestDTO.AnswerItem("q_0", List.of("opt_0", "opt_1"), null));
        var packed = StudioAgentAskUserSupport.packAnswer(
                new AskUserAnswerRequestDTO(null, null, answers), answers, questions);
        assertEquals("你说的「场景卡」具体指哪种节点？：其实是某张图片节点（image）、画布操作（添加节点）", packed.getValue());
    }

    @Test
    void normalizeAndPackTolerateNullAnswerItemsAndNullOptionIds() {
        List<String> optionIds = new java.util.ArrayList<>();
        optionIds.add(null);
        optionIds.add("opt_0");
        List<AskUserAnswerRequestDTO.AnswerItem> raw = new java.util.ArrayList<>();
        raw.add(null);
        raw.add(new AskUserAnswerRequestDTO.AnswerItem("q_0", optionIds, "补充"));
        AskUserAnswerRequestDTO req = new AskUserAnswerRequestDTO(null, null, raw);

        List<AskUserAnswerRequestDTO.AnswerItem> normalized = StudioAgentAskUserSupport.normalizeAnswers(req);
        assertEquals(1, normalized.size());

        List<Map<String, Object>> questions = List.of(Map.of(
                "id", "q_0",
                "question", "风格？",
                "options", List.of(Map.of("id", "opt_0", "label", "写实"))));
        var packed = StudioAgentAskUserSupport.packAnswer(req, normalized, questions);
        assertEquals("风格？：写实、补充", packed.getValue());
        assertEquals(List.of(), StudioAgentAskUserSupport.normalizeAnswers(null));
    }
}
