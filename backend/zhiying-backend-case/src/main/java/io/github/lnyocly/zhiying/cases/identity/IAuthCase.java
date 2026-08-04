package io.github.lnyocly.zhiying.cases.identity;

import io.github.lnyocly.zhiying.api.identity.dto.AuthSessionResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.EmailVerificationSentResponseDTO;
import io.github.lnyocly.zhiying.api.identity.dto.LoginRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.RegisterRequestDTO;
import io.github.lnyocly.zhiying.api.identity.dto.UserResponseDTO;

public interface IAuthCase {
    EmailVerificationSentResponseDTO register(RegisterRequestDTO request);

    AuthSessionResponseDTO verifyEmail(String token);

    AuthSessionResponseDTO login(LoginRequestDTO request);

    AuthSessionResponseDTO refresh(String refreshToken);

    void logout(String refreshToken);

    UserResponseDTO me();
}
