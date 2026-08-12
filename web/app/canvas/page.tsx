import { RequireAuth } from "@/components/auth/require-auth";
import { CreateFlow } from "@/components/create/create-flow";
import { parseCanvasLaunchParams } from "@/lib/zhiying/launch-params";

export default async function CanvasPage({
  searchParams,
}: {
  searchParams: Promise<{
    prompt?: string;
    projectId?: string;
    model?: string;
    ratio?: string;
    duration?: string;
    sessionId?: string;
    readonly?: string;
  }>;
}) {
  const params = await searchParams;
  const launch = parseCanvasLaunchParams(params);
  return (
    <RequireAuth>
      <CreateFlow launch={launch} />
    </RequireAuth>
  );
}
