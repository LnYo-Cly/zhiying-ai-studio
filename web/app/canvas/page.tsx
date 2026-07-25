import { RequireAuth } from "@/components/auth/require-auth";
import { XyqCreateFlow } from "@/components/create/xyq-create-flow";

export default async function CanvasPage({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string; projectId?: string }>;
}) {
  const params = await searchParams;
  return (
    <RequireAuth>
      <XyqCreateFlow prompt={params.prompt ?? ""} />
    </RequireAuth>
  );
}
