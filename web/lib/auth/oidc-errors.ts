const OIDC_ERROR_MESSAGES: Record<string, string> = {
  oidc_state_invalid: "登录请求已失效或不是从当前浏览器发起，请重新点击企业 SSO 登录。",
  oidc_id_token_invalid: "身份提供方返回的登录凭证无法验证，请联系管理员检查 SSO 配置。",
  oidc_unavailable: "企业 SSO 服务暂时不可用，请稍后重试或使用密码登录。",
  oidc_provider_not_found: "该企业 SSO 提供方不存在或已停用，请刷新页面后重试。",
  oidc_code_missing: "身份提供方没有返回授权结果，请重新发起登录。",
  auth_forbidden: "当前账号没有访问权限，请联系管理员确认账号状态。",
  auth_email_unverified: "邮箱尚未验证，请先完成邮箱验证或联系管理员。",
  account_not_linked: "该企业身份尚未绑定知影账号，请先用密码登录，再到设置页绑定企业 SSO。",
  identity_taken: "该企业身份已绑定其他知影账号，请联系管理员处理后再试。",
  idp_error: "身份提供方拒绝了本次登录，请重试或联系管理员。",
  oidc_email_domain_not_allowed: "该邮箱域不在允许范围内，请联系管理员将你的邮箱域加入允许列表。",
};

export const OIDC_ERROR_FALLBACK = "企业 SSO 登录未完成，请重试或使用密码登录。";

/** 只按本地固定表渲染文案；查询参数里的未知值绝不回显。 */
export function oidcErrorMessage(value?: string) {
  if (!value) return "";
  return OIDC_ERROR_MESSAGES[value] ?? OIDC_ERROR_FALLBACK;
}
