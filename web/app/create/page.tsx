import { XyqCreateFlow } from "@/components/create/xyq-create-flow";

export default async function CreatePage({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string }>;
}) {
  const params = await searchParams;
  const prompt = params.prompt || "雨夜天台短剧，角色在护栏边回头，镜头缓慢推进。";
  return <XyqCreateFlow prompt={prompt} />;
}
