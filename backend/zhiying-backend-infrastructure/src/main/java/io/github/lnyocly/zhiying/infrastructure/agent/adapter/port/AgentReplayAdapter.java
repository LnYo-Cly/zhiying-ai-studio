package io.github.lnyocly.zhiying.infrastructure.agent.adapter.port;

import io.github.lnyocly.ai4j.agent.replay.JsonlIoCaptureSink;
import io.github.lnyocly.ai4j.agent.replay.NodeIoRecord;
import io.github.lnyocly.zhiying.domain.agent.adapter.port.AgentReplayPort;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Read-only replay over captured NodeIoRecords (contract §11.2). Model outputs are the
 * captured values; tools are never re-executed, nothing is billed or generated.
 */
@Component
public class AgentReplayAdapter implements AgentReplayPort {

    private static final Pattern SAFE_RUN_ID = Pattern.compile("[A-Za-z0-9_-]{1,80}");

    @Value("${zhiying.agent.capture.dir:./data/agent-capture}")
    private String captureDir;

    @Override
    public List<Map<String, Object>> steps(String runId) {
        if (runId == null || !SAFE_RUN_ID.matcher(runId).matches()) {
            throw new IllegalStateException("invalid run id");
        }
        Path file = findCaptureFile(runId);
        if (file == null) {
            throw new IllegalStateException("capture file not found for run: " + runId);
        }
        List<NodeIoRecord> records = JsonlIoCaptureSink.load(file);
        List<Map<String, Object>> steps = new ArrayList<>();
        int seq = 0;
        for (NodeIoRecord record : records) {
            seq++;
            Map<String, Object> step = new LinkedHashMap<>();
            step.put("seq", seq);
            step.put("nodeType", record.getNodeType() == null ? null : record.getNodeType().name());
            step.put("name", record.getNodeId() != null ? record.getNodeId() : record.getModelId());
            step.put("status", "done");
            boolean model = record.getNodeType() == NodeIoRecord.NodeType.MODEL;
            if (model) {
                step.put("modelInput", record.getInputs());
                step.put("modelOutput", record.getOutputs() != null ? record.getOutputs() : record.getOutputText());
            } else {
                step.put("toolArgs", record.getInputs());
                step.put("toolResult", record.getOutputs() != null ? record.getOutputs() : record.getOutputText());
            }
            steps.add(step);
        }
        return steps;
    }

    private Path findCaptureFile(String runId) {
        Path root = Path.of(captureDir);
        if (!Files.isDirectory(root)) return null;
        // day directories: <root>/<yyyy-MM-dd>/<runId>.jsonl
        try {
            Stream<Path> days = Files.list(root);
            try (days) {
                return days.filter(Files::isDirectory)
                        .map(day -> day.resolve(runId + ".jsonl"))
                        .filter(Files::isRegularFile)
                        .findFirst()
                        .orElse(null);
            }
        } catch (IOException exception) {
            return null;
        }
    }
}
