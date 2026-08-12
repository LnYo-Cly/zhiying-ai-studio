package io.github.lnyocly.zhiying.infrastructure.identity.gateway;

import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import io.github.lnyocly.zhiying.domain.identity.adapter.port.EmailVerificationMailPort;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

import java.io.UnsupportedEncodingException;

@Service
public class EmailVerificationMailer implements EmailVerificationMailPort {

    private final JavaMailSender mailSender;
    private final String from;
    private final String verificationUrlTemplate;

    public EmailVerificationMailer(
            JavaMailSender mailSender,
            @Value("${zhiying.auth.mail-from}") String from,
            @Value("${zhiying.auth.email-verification-url-template}") String verificationUrlTemplate
    ) {
        this.mailSender = mailSender;
        this.from = from;
        this.verificationUrlTemplate = verificationUrlTemplate;
    }

    @Override
    public void send(String to, String displayName, String token, long expiresInSeconds) {
        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, "UTF-8");
            helper.setTo(to);
            helper.setFrom(from, "知影");
            helper.setSubject("验证你的知影账号");
            helper.setText(html(displayName, verifyUrl(token), expiresInSeconds), true);
            mailSender.send(message);
        } catch (MessagingException | UnsupportedEncodingException | MailException exception) {
            throw new IllegalStateException("验证邮件发送失败", exception);
        }
    }

    private String verifyUrl(String token) {
        return String.format(verificationUrlTemplate, token);
    }

    private String html(String displayName, String verifyUrl, long expiresInSeconds) {
        String safeName = HtmlUtils.htmlEscape(displayName);
        String safeUrl = HtmlUtils.htmlEscape(verifyUrl);
        long minutes = Math.max(1, expiresInSeconds / 60);
        // Email-client friendly table layout. Keep styles inline.
        // QQ Mail may rewrite localhost links through spamcheck; always show raw copyable URL.
        return """
                <!doctype html>
                <html lang="zh-CN">
                <head>
                  <meta charset="UTF-8">
                  <meta name="viewport" content="width=device-width, initial-scale=1.0">
                  <meta name="color-scheme" content="light dark">
                  <title>验证你的知影账号</title>
                </head>
                <body style="margin:0;padding:0;background:#f7f7f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#0f1419;">
                  <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="background:#f7f7f7;padding:32px 12px;">
                    <tr>
                      <td align="center">
                        <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background:#ffffff;border:1px solid #eff3f4;border-radius:16px;overflow:hidden;">
                          <tr>
                            <td style="padding:28px 28px 8px 28px;">
                              <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" border="0">
                                <tr>
                                  <td style="font-size:20px;font-weight:800;letter-spacing:-0.04em;color:#0f1419;">知影</td>
                                  <td align="right" style="font-size:12px;color:#536471;">账号验证</td>
                                </tr>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td style="padding:12px 28px 0 28px;">
                              <div style="height:1px;background:#eff3f4;line-height:1px;font-size:1px;">&nbsp;</div>
                            </td>
                          </tr>
                          <tr>
                            <td style="padding:28px 28px 8px 28px;">
                              <h1 style="margin:0 0 12px 0;font-size:28px;line-height:1.25;font-weight:800;letter-spacing:-0.04em;color:#0f1419;">确认你的邮箱</h1>
                              <p style="margin:0;font-size:15px;line-height:1.7;color:#536471;">你好，%s。点下面的按钮完成验证，即可开始使用知影。</p>
                            </td>
                          </tr>
                          <tr>
                            <td style="padding:24px 28px 8px 28px;">
                              <a href="%s" style="display:inline-block;background:#0f1419;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:12px 22px;border-radius:999px;">验证邮箱</a>
                            </td>
                          </tr>
                          <tr>
                            <td style="padding:18px 28px 8px 28px;">
                              <p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:#536471;">按钮打不开时，把下面链接复制到浏览器打开。链接 %d 分钟内有效。</p>
                              <p style="margin:0;padding:12px 14px;border:1px solid #eff3f4;border-radius:12px;background:#f7f9f9;font-size:12px;line-height:1.6;color:#0f1419;word-break:break-all;">%s</p>
                            </td>
                          </tr>
                          <tr>
                            <td style="padding:20px 28px 28px 28px;">
                              <p style="margin:0;font-size:12px;line-height:1.6;color:#8b98a5;">如果这不是你的操作，忽略这封邮件即可。</p>
                            </td>
                          </tr>
                        </table>
                        <p style="margin:16px 0 0 0;font-size:11px;line-height:1.6;color:#8b98a5;">知影 · 创作工作台</p>
                      </td>
                    </tr>
                  </table>
                </body>
                </html>
                """.formatted(safeName, safeUrl, minutes, safeUrl);
    }
}
