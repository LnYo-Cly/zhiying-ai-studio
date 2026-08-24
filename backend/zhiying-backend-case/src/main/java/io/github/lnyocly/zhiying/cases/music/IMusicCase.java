package io.github.lnyocly.zhiying.cases.music;

import io.github.lnyocly.zhiying.api.music.dto.MusicTaskResponseDTO;
import io.github.lnyocly.zhiying.api.music.dto.SunoMusicRequestDTO;

public interface IMusicCase {
    MusicTaskResponseDTO submit(SunoMusicRequestDTO request);

    MusicTaskResponseDTO get(String taskId);
}
