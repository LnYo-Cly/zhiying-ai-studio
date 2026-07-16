import { XyqCreateFlow } from "@/components/create/xyq-create-flow";

export default async function CanvasPage({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string }>;
}) {
  const params = await searchParams;
  return <XyqCreateFlow prompt={params.prompt ?? ""} />;
}
