import { RequireAuth } from "@/components/auth/require-auth";
import { XyqCreateFlow } from "@/components/create/xyq-create-flow";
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
  }>;
}) {
  const params = await searchParams;
  const launch = parseCanvasLaunchParams(params);
  return (
    <RequireAuth>
      <XyqCreateFlow launch={launch} />
    </RequireAuth>
  );
}
