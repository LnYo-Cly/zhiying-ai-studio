import { redirect } from "next/navigation";

export default async function CreatePage({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string }>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  if (params.prompt) query.set("prompt", params.prompt);
  const suffix = query.toString() ? `?${query}` : "";
  redirect(`/canvas${suffix}`);
}
