// 注册/登录表单的唯一校验权威。整页登录与首页登录弹窗共用，
// 避免同一注册业务出现两套不一致的必填规则。
export type AuthFormMode = "login" | "register" | "forgot" | "reset";

export function validateAuthForm(input: {
  mode: AuthFormMode;
  email: string;
  password: string;
  confirmPassword: string;
  agree: boolean;
}): string {
  if (input.mode !== "reset" && !/^\S+@\S+\.\S+$/.test(input.email.trim())) return "请输入有效邮箱。";
  if (input.mode === "forgot") return "";
  if (input.password.length < 10) return "密码至少需要 10 位。";
  if (input.mode === "register" || input.mode === "reset") {
    if (input.password !== input.confirmPassword) return "两次输入的密码不一致。";
  }
  if (input.mode === "register" && !input.agree) return "请先同意用户协议和隐私政策。";
  return "";
}
