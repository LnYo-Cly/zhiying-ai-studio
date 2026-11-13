package io.github.lnyocly.zhiying.infrastructure.agent.runtime;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Y3-PR3 / G6 抽取过滤规则（设计 §4.2）：置信度门槛、每轮 5 条、500 字符截断、批内去重、类别白名单。 */
class StudioMemoryCandidatesTest {

    @Test
    void lowConfidenceIsDropped() {
        List<StudioMemoryCandidates.Candidate> kept = StudioMemoryCandidates.parse("""
                [{"kind":"character","text":"林澈：雨夜侦探","confidence":0.59},
                 {"kind":"style","text":"冷色高反差","confidence":0.60}]
                """);

        assertEquals(1, kept.size());
        assertEquals("冷色高反差", kept.get(0).text());
    }

    @Test
    void atMostFivePerTurnKeepingModelOrder() {
        StringBuilder raw = new StringBuilder("[");
        for (int index = 0; index < 8; index++) {
            if (index > 0) {
                raw.append(',');
            }
            raw.append("{\"kind\":\"fact\",\"text\":\"第").append(index).append("条\",\"confidence\":0.9}");
        }
        raw.append(']');

        List<StudioMemoryCandidates.Candidate> kept = StudioMemoryCandidates.parse(raw.toString());

        assertEquals(5, kept.size());
        assertEquals("第0条", kept.get(0).text());
        assertEquals("第4条", kept.get(4).text());
    }

    @Test
    void textIsTruncatedTo500Chars() {
        String longText = "字".repeat(620);
        List<StudioMemoryCandidates.Candidate> kept = StudioMemoryCandidates.parse(
                "[{\"kind\":\"fact\",\"text\":\"" + longText + "\",\"confidence\":0.9}]");

        assertEquals(1, kept.size());
        assertEquals(StudioMemoryCandidates.MAX_TEXT_CHARS, kept.get(0).text().length());
    }

    @Test
    void unknownKindAndBlankTextAreDropped() {
        List<StudioMemoryCandidates.Candidate> kept = StudioMemoryCandidates.parse("""
                [{"kind":"mood","text":"未知类别","confidence":0.9},
                 {"kind":"fact","text":"   ","confidence":0.9},
                 {"kind":"fact","text":"9:16 竖屏","confidence":0.9}]
                """);

        assertEquals(1, kept.size());
        assertEquals("9:16 竖屏", kept.get(0).text());
    }

    @Test
    void duplicateTextInsideOneBatchIsCollapsedAfterNormalization() {
        List<StudioMemoryCandidates.Candidate> kept = StudioMemoryCandidates.parse("""
                [{"kind":"character","text":"林澈：雨夜侦探","confidence":0.9},
                 {"kind":"character","text":"  林澈：雨夜侦探  ","confidence":0.9},
                 {"kind":"character","text":"\\t林澈：雨夜侦探\\n","confidence":0.9}]
                """);

        assertEquals(1, kept.size());
        assertEquals("林澈：雨夜侦探", kept.get(0).text());
    }

    @Test
    void nonJsonOutputIsAnEmptyExtractionNotAnError() {
        assertTrue(StudioMemoryCandidates.parse("这轮没有可记的内容").isEmpty());
        assertTrue(StudioMemoryCandidates.parse(null).isEmpty());
        assertTrue(StudioMemoryCandidates.parse("{not even json}").isEmpty());
    }

    @Test
    void hashIsTheDedupKeyOverNormalizedText() {
        String hash = StudioMemoryCandidates.hash(StudioMemoryCandidates.normalize(" 林澈：雨夜侦探 "));
        assertEquals(64, hash.length());
        assertEquals(hash, StudioMemoryCandidates.hash(StudioMemoryCandidates.normalize("林澈：雨夜侦探")));
        assertNotEquals(hash, StudioMemoryCandidates.hash(StudioMemoryCandidates.normalize("林澈：白昼侦探")));
    }
}
