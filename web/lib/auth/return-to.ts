const FALLBACK_RETURN_TO = "/";

/**
 * 只允许站内相对路径。控制字符、反斜杠和协议相对地址都会把导航带出站点。
 */
export function sanitizeReturnTo(value?: string) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f]/.test(value)) {
    return FALLBACK_RETURN_TO;
  }
  return value;
}
