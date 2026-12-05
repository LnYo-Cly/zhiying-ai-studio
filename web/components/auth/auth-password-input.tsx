import { Eye, EyeOff } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";

/** 登录/注册密码框：ui input-group（shadcn 官方密码可见性切换模式）。 */
export function PasswordInput({ id, value, onChange, visible, onToggle, autoComplete }: { id: string; value: string; onChange: (value: string) => void; visible: boolean; onToggle: () => void; autoComplete: string }) {
  return (
    <InputGroup className="h-11 rounded-md border-auth-line bg-white text-auth-ink focus-within:border-auth-line-strong">
      <InputGroupInput id={id} name={id} type={visible ? "text" : "password"} autoComplete={autoComplete} value={value} onChange={(event) => onChange(event.target.value)} placeholder="请输入密码" className="h-full text-auth-ink placeholder:text-auth-ink-floor" />
      <InputGroupAddon align="inline-end">
        <InputGroupButton type="button" size="icon-xs" className="text-auth-ink-muted hover:text-auth-ink" onClick={onToggle} aria-label={visible ? "隐藏密码" : "显示密码"}>
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}
