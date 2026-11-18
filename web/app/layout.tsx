import type { Metadata } from "next";
import localFont from "next/font/local";
import { Geist_Mono } from "next/font/google";
import { ThemeSync } from "@/components/theme/theme-sync";
import { PageViewBeacon } from "@/components/telemetry/page-view-beacon";
import { Toaster } from "@/components/ui/toast";
import "./globals.css";

// ponytail: Pretendard 走 npm 依赖（pretendard 包），next/font/local 自托管打包，无外部请求。
const pretendard = localFont({
  src: "../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
  variable: "--font-sans",
  display: "swap",
  weight: "45 920",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "知影 · AI 创作工作台",
  description:
    "知你所想 —— 模型中立、资产私人的个人 AI 影视 / 短剧 / 漫剧创作工作台。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="zh-CN"
      className={`${pretendard.variable} ${geistMono.variable} h-full antialiased dark`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeSync />
        <PageViewBeacon />
        {children}
        <Toaster />
      </body>
    </html>
  );
}
