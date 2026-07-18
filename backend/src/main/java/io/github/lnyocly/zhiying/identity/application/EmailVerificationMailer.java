package io.github.lnyocly.zhiying.identity.application;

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
public class EmailVerificationMailer {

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
        return """
                <!doctype html>
                <html lang="zh-CN">
                <head>
                  <meta charset="UTF-8">
                  <meta name="viewport" content="width=device-width, initial-scale=1.0">
                  <title>验证你的知影账号</title>
                </head>
                <body style="margin:0;background:#0f1020;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f8fafc;">
                  <div style="max-width:640px;margin:0 auto;padding:32px 18px;">
                    <div style="background:linear-gradient(135deg,#191a32 0%%,#261447 55%%,#101827 100%%);border:1px solid rgba(255,255,255,.12);border-radius:24px;overflow:hidden;box-shadow:0 24px 80px rgba(0,0,0,.32);">
                      <div style="padding:28px 32px 12px;">
                        <div style="display:inline-block;padding:6px 12px;border-radius:999px;background:rgba(168,85,247,.18);color:#d8b4fe;font-size:13px;letter-spacing:.04em;">ZHIYING ACCOUNT</div>
                        <h1 style="margin:20px 0 10px;font-size:28px;line-height:1.25;color:#ffffff;">欢迎来到知影</h1>
                        <p style="margin:0;color:#cbd5e1;font-size:16px;line-height:1.7;">你好，%s。点击下面按钮完成邮箱验证，开始沉淀你的角色、场景和参考资产。</p>
                      </div>
                      <div style="padding:20px 32px 32px;">
                        <a href="%s" style="display:inline-block;padding:14px 22px;border-radius:14px;background:#a855f7;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;">验证邮箱并继续</a>
                        <p style="margin:20px 0 0;color:#94a3b8;font-size:13px;line-height:1.7;">链接 %d 分钟内有效。如果按钮无法打开，请复制下面链接到浏览器：</p>
                        <p style="word-break:break-all;margin:10px 0 0;padding:12px;border-radius:12px;background:rgba(15,23,42,.7);color:#c4b5fd;font-size:12px;">%s</p>
                      </div>
                    </div>
                    <p style="text-align:center;color:#64748b;font-size:12px;margin:18px 0 0;">如果这不是你的操作，可以忽略这封邮件。</p>
                  </div>
                </body>
                </html>
                """.formatted(safeName, safeUrl, minutes, safeUrl);
    }
}
