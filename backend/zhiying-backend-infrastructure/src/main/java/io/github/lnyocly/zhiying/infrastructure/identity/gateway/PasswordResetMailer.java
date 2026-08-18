package io.github.lnyocly.zhiying.infrastructure.identity.gateway;

import io.github.lnyocly.zhiying.domain.identity.adapter.port.PasswordResetMailPort;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

import java.io.UnsupportedEncodingException;

@Service
public class PasswordResetMailer implements PasswordResetMailPort {

    private final JavaMailSender mailSender;
    private final String from;
    private final String resetUrlTemplate;

    public PasswordResetMailer(
            JavaMailSender mailSender,
            @Value("${zhiying.auth.mail-from}") String from,
            @Value("${zhiying.auth.password-reset-url-template}") String resetUrlTemplate) {
        this.mailSender = mailSender;
        this.from = from;
        this.resetUrlTemplate = resetUrlTemplate;
    }

    @Override
    public void send(String to, String displayName, String token, long expiresInSeconds) {
        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, "UTF-8");
            helper.setTo(to);
            helper.setFrom(from, "知影");
            helper.setSubject("重置你的知影密码");
            helper.setText(html(displayName, String.format(resetUrlTemplate, token), expiresInSeconds), true);
            mailSender.send(message);
        } catch (MessagingException | UnsupportedEncodingException | MailException exception) {
            throw new IllegalStateException("重置邮件发送失败", exception);
        }
    }

    private String html(String displayName, String resetUrl, long expiresInSeconds) {
        String safeName = HtmlUtils.htmlEscape(displayName);
        String safeUrl = HtmlUtils.htmlEscape(resetUrl);
        long minutes = Math.max(1, expiresInSeconds / 60);
        return """
                <!doctype html>
                <html lang="zh-CN">
                <head><meta charset="utf-8"></head>
                <body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,'Segoe UI','Microsoft YaHei',sans-serif;">
                  <table role="presentation" width="100%%" cellpadding="0" cellspacing="0"><tr><td align="center">
                    <table role="presentation" width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;padding:32px;">
                      <tr><td style="font-size:18px;font-weight:700;color:#18181b;padding-bottom:8px;">重置你的知影密码</td></tr>
                      <tr><td style="font-size:14px;color:#52525b;padding-bottom:20px;">你好，%s。我们收到了重置你账号密码的请求。链接 %d 分钟内有效。</td></tr>
                      <tr><td align="center" style="padding-bottom:20px;">
                        <a href="%s" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;border-radius:10px;padding:12px 28px;font-size:14px;font-weight:600;">重置密码</a>
                      </td></tr>
                      <tr><td style="font-size:13px;color:#a1a1aa;">如果按钮无法点击，请复制此链接到浏览器：<br><a href="%s" style="color:#2563eb;word-break:break-all;">%s</a><br><br>如果这不是你本人的操作，请忽略本邮件，密码不会变更。</td></tr>
                    </table>
                  </td></tr></table>
                </body>
                </html>
                """.formatted(safeName, minutes, safeUrl, safeUrl, safeUrl);
    }
}
