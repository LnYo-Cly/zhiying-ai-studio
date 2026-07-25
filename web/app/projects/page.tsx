import type { Metadata } from "next";

import { RequireAuth } from "@/components/auth/require-auth";
import { ProjectsPage } from "@/components/projects/projects-page";

export const metadata: Metadata = {
  title: "我的项目 · 知影",
  description: "管理知影项目与资产。",
};

export default function ProjectsRoute() {
  return (
    <RequireAuth>
      <ProjectsPage />
    </RequireAuth>
  );
}
