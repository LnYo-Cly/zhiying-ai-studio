/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { WorkflowImageAsset } from "@/lib/zhiying/workflow-model";
import { ImageContentPreview, VideoContentPreview } from "./workflow-node-media-preview";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock("@/lib/auth/auth-client", () => ({
  api: apiMock,
  getStoredUser: () => null,
}));

const four: WorkflowImageAsset[] = [
  { url: "https://cdn.example/a.png" },
  { url: "https://cdn.example/b.png" },
  { url: "https://cdn.example/c.png" },
  { url: "https://cdn.example/d.png" },
];

describe("ImageContentPreview 多图折叠展开（NC-05）", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = "";
  });

  test("单图节点不渲染展开角标", async () => {
    await act(async () => {
      root.render(<ImageContentPreview assets={[{ url: "https://cdn.example/only.png" }]} />);
    });
    expect(container.querySelector('[aria-label^="展开全部"]')).toBeNull();
    expect(container.querySelector("[data-image-content-preview]")).not.toBeNull();
  });

  test.each(["persisted", "delivery"] as const)("图片 %s 失败使用中性卡面和紧凑角标", async (failure) => {
    await act(async () => {
      root.render(
        <ImageContentPreview assets={[{ url: "https://cdn.example/broken.png", ...(failure === "persisted" ? { status: "error" as const } : {}) }]} />,
      );
    });
    if (failure === "delivery") {
      const image = container.querySelector("img");
      expect(image).not.toBeNull();
      await act(async () => { image!.dispatchEvent(new Event("error")); });
    }
    const surface = container.querySelector<HTMLElement>("[data-image-asset-error]");
    expect(surface).not.toBeNull();
    expect(surface!.getAttribute("aria-label")).toBe("图片加载失败");
    expect(surface!.textContent).toContain("图片加载失败，请重新上传");
    expect(surface!.classList).toContain("bg-surface-deep");
    expect(surface!.className).not.toContain("accent-danger");
    const badge = surface!.querySelector<HTMLElement>('[data-slot="badge"]');
    expect(badge!.classList).toContain("size-6");
    expect(badge!.classList).toContain("text-accent-danger");
    expect(container.querySelector('[aria-label="直接重试生成"]')).toBeNull();
  });

  test("多图角标点开 overlay：网格数=资产数，主图卡带收起", async () => {
    const picks: number[] = [];
    await act(async () => {
      root.render(<ImageContentPreview assets={four} selectedIndex={0} onSelectIndex={(i) => picks.push(i)} />);
    });
    const badge = container.querySelector<HTMLButtonElement>('[aria-label="展开全部 4 张图片"]');
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toContain("4张");

    await act(async () => { badge!.click(); });
    const overlay = document.body.querySelector("[data-image-grid-overlay]");
    expect(overlay).not.toBeNull();
    expect(overlay!.querySelectorAll("[data-image-grid-cell]")).toHaveLength(4);
    // 主图（index 0）：下载+收起；其余：下载+设为主图
    expect(overlay!.querySelector('[aria-label="收起图片网格"]')).not.toBeNull();
    expect(overlay!.querySelectorAll('[aria-label^="设第"]')).toHaveLength(3);
    expect(overlay!.querySelectorAll('[aria-label^="下载第"]')).toHaveLength(4);
    expect(picks).toEqual([]);
  });

  test("overlay 内设为主图：回调持久化序号且 overlay 保持打开", async () => {
    const picks: number[] = [];
    await act(async () => {
      root.render(<ImageContentPreview assets={four} selectedIndex={0} onSelectIndex={(i) => picks.push(i)} />);
    });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="展开全部 4 张图片"]')!.click();
    });
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('[aria-label="设第 2 张为主图"]')!.click();
    });
    expect(picks).toEqual([1]);
    const overlay = document.body.querySelector("[data-image-grid-overlay]");
    expect(overlay).not.toBeNull();
    // 主图徽标迁移到第 2 卡，收起钮随之迁移（span 判定，避免误中“设为主图”按钮文案）
    const cells = overlay!.querySelectorAll("[data-image-grid-cell]");
    const badgeOwner = [...cells].findIndex((c) => [...c.querySelectorAll("span")].some((s) => s.textContent?.trim() === "主图"));
    expect(badgeOwner).toBe(1);
    expect(cells[1]!.className).toContain("ring-canvas-emphasis");
    expect(cells[0]!.className).toContain("ring-line");
    expect(cells[1]!.querySelector('[aria-label="收起图片网格"]')).not.toBeNull();
    expect(overlay!.querySelectorAll('[aria-label^="设第"]')).toHaveLength(3);
  });

  test("收起按钮与 Esc 均关闭 overlay", async () => {
    await act(async () => {
      root.render(<ImageContentPreview assets={four} selectedIndex={0} />);
    });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="展开全部 4 张图片"]')!.click();
    });
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>('[aria-label="收起图片网格"]')!.click();
    });
    expect(document.body.querySelector("[data-image-grid-overlay]")).toBeNull();

    // Esc 路径（Radix DismissableLayer 监听 document keydown）
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="展开全部 4 张图片"]')!.click();
    });
    expect(document.body.querySelector("[data-image-grid-overlay]")).not.toBeNull();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(document.body.querySelector("[data-image-grid-overlay]")).toBeNull();
  });

  test("loading/error 资源在网格中显式呈现", async () => {
    const assets: WorkflowImageAsset[] = [
      { url: "", status: "loading" },
      { url: "", status: "error", errorDetails: "审核拒绝" },
      { url: "https://cdn.example/ok.png" },
    ];
    await act(async () => {
      root.render(<ImageContentPreview assets={assets} selectedIndex={2} />);
    });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="展开全部 3 张图片"]')!.click();
    });
    const overlay = document.body.querySelector("[data-image-grid-overlay]")!;
    expect(overlay.querySelector('[aria-label="第 1 张生成中"]')).not.toBeNull();
    expect(overlay.querySelector('[title="审核拒绝"]')).not.toBeNull();
    // 失败/加载卡不出操作钮；仅成功卡有下载+收起（它是主图）
    expect(overlay.querySelectorAll('[aria-label^="下载第"]')).toHaveLength(1);
    expect(overlay.querySelector('[aria-label="收起图片网格"]')).not.toBeNull();
  });

  test("下载按钮打开对应资产 URL", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    try {
      await act(async () => {
        root.render(<ImageContentPreview assets={four} selectedIndex={0} />);
      });
      await act(async () => {
        container.querySelector<HTMLButtonElement>('[aria-label="展开全部 4 张图片"]')!.click();
      });
      await act(async () => {
        document.body.querySelector<HTMLButtonElement>('[aria-label="下载第 3 张"]')!.click();
      });
      expect(open).toHaveBeenCalledWith("https://cdn.example/c.png", "_blank");
    } finally {
      open.mockRestore();
    }
  });
});

describe("VideoContentPreview 签名续签保活", () => {
  let container: HTMLDivElement;
  let root: Root;
  const expiresAt = Math.floor(Date.now() / 1000) + 10;
  const NEAR_EXPIRY = `/api/v1/projects/prj_1/assets/ast_1/files/asf_1/content?expires=${expiresAt}&signature=old`;
  const REFRESHED = `https://cdn.example/renewed.mp4?expires=${expiresAt + 300}&signature=new`;

  beforeEach(() => {
    apiMock.mockReset();
    apiMock.mockImplementation(async () => ({ deliveryUrl: REFRESHED }));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = "";
  });

  async function flush() {
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  }

  test("同一 assetId 续签换 delivery.src 时 <video> DOM 实例不重建", async () => {
    // 手动控制续签 Promise：先停在「续签在途」再放行，隔离出 src 变更那一刻的 DOM 身份。
    const renew = { resolve: null as null | ((value: { deliveryUrl: string }) => void) };
    apiMock.mockImplementation(() => new Promise((resolve) => { renew.resolve = resolve; }));

    await act(async () => {
      root.render(<VideoContentPreview projectId="prj_1" assetId="ast_1" src={NEAR_EXPIRY} />);
    });
    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    expect(video!.getAttribute("src")).toBe(NEAR_EXPIRY);
    expect(renew.resolve).not.toBeNull();

    await act(async () => {
      renew.resolve!({ deliveryUrl: REFRESHED });
      await Promise.resolve();
      await Promise.resolve();
    });

    // 同一资产只换 src：DOM 实例必须是同一个，播放器不卸载重建。
    expect(container.querySelector("video")).toBe(video);
    expect(video!.getAttribute("src")).toBe(REFRESHED);
  });

  test("切换到另一个资产才重建 <video>", async () => {
    await act(async () => {
      root.render(<VideoContentPreview projectId="prj_1" assetId="ast_1" src={NEAR_EXPIRY} />);
    });
    const first = container.querySelector("video");
    await act(async () => {
      root.render(<VideoContentPreview projectId="prj_1" assetId="ast_2" src={NEAR_EXPIRY} />);
    });
    await flush();
    expect(container.querySelector("video")).not.toBe(first);
  });
});