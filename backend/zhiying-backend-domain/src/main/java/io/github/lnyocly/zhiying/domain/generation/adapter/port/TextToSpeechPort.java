package io.github.lnyocly.zhiying.domain.generation.adapter.port;

public interface TextToSpeechPort {
    boolean isConfigured();

    SpeechAudio synthesize(String userId, String model, String text, String voice, String format, double speed) throws Exception;

    record SpeechAudio(byte[] content, String contentType) {}
}
