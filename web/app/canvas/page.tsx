import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { CreateFlow } from "@/components/create/create-flow";
import { parseCanvasLaunchParams } from "@/lib/zhiying/launch-params";

export default async function CanvasPage({
  searchParams,
}: {
  searchParams: Promise<{
    prompt?: string;
    flow?: string;
    projectId?: string;
    model?: string;
    ratio?: string;
    duration?: string;
    sessionId?: string;
    readonly?: string;
    new?: string;
  }>;
}) {
  const params = await searchParams;
  // 服务端门控只看 zhiying_rt 是否存在（httpOnly cookie 服务端可读）；
  // access token 由客户端启动时用 cookie 静默 refresh 重建。
  // 门控放在 page 而非 layout：layout 拿不到 searchParams，会丢失 returnTo 的
  // canvas 启动参数（prompt/projectId 等）。
  const cookieStore = await cookies();
  if (!cookieStore.get("zhiying_rt")) {
    const query = new URLSearchParams(
      Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined)
    ).toString();
    redirect(`/login?returnTo=${encodeURIComponent(query ? `/canvas?${query}` : "/canvas")}`);
  }
  const launch = parseCanvasLaunchParams(params);
  return <CreateFlow launch={launch} />;
}
