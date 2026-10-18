import { fetchModelLogo } from "@/lib/zhiying/model-logo";

// 模型品牌 logo 同源代理：长缓存头由 fetchModelLogo 统一下发（见该模块注释）。
export async function GET(request: Request) {
  return fetchModelLogo(new URL(request.url).searchParams.get("provider") ?? "");
}
