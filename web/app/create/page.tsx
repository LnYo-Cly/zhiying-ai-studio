import { redirect } from "next/navigation";

export default async function CreatePage({
  searchParams,
}: {
  searchParams: Promise<{ prompt?: string }>;
}) {
  const params = await searchParams;
  const query = params.prompt ? `?prompt=${encodeURIComponent(params.prompt)}` : "";
  redirect(`/canvas${query}`);
}
