import type { DirectorViewMode } from "./director-view-modes";

/**
 * 四视图布局的窗格几何。
 *
 * 四视图是视口布局而非第九种取景：左上自由窗格保持完整交互（环绕/变换/选择），
 * 其余三个正交窗格只读展示对齐关系。双击某窗格切到对应单视图（宿主处理）。
 *
 * 坐标系分两套：DOM 事件用左上原点（clientX/Y - bounds），
 * three setViewport/setScissor 用左下原点——pane 同时给两种 y。
 */

export type DirectorQuadPaneId = "free" | "top" | "front" | "right";

export type DirectorQuadPane = {
    id: DirectorQuadPaneId;
    label: string;
    /** 双击窗格后要切到的单视图取景模式。 */
    viewMode: DirectorViewMode;
    /** DOM 坐标（左上原点，CSS px）。 */
    x: number;
    y: number;
    width: number;
    height: number;
    /** GL 坐标（左下原点，CSS px；renderer 内部乘 pixelRatio）。 */
    glY: number;
};

const QUAD_LAYOUT: Array<{ id: DirectorQuadPaneId; label: string; viewMode: DirectorViewMode; col: 0 | 1; row: 0 | 1 }> = [
    { id: "free", label: "自由", viewMode: "free", col: 0, row: 0 },
    { id: "top", label: "俯视", viewMode: "top", col: 1, row: 0 },
    { id: "front", label: "正视", viewMode: "front", col: 0, row: 1 },
    { id: "right", label: "右视", viewMode: "right", col: 1, row: 1 },
];

/** 按容器尺寸划分 2x2 窗格；宽高 ≤0 时返回空数组（视口未布局就不渲染）。 */
export function resolveDirectorQuadPanes(width: number, height: number): DirectorQuadPane[] {
    if (!(width > 0) || !(height > 0) || !Number.isFinite(width) || !Number.isFinite(height)) return [];
    const halfW = Math.floor(width / 2);
    const halfH = Math.floor(height / 2);
    return QUAD_LAYOUT.map((item) => {
        const x = item.col === 0 ? 0 : halfW;
        const y = item.row === 0 ? 0 : halfH;
        const paneWidth = item.col === 0 ? halfW : width - halfW;
        const paneHeight = item.row === 0 ? halfH : height - halfH;
        return { ...item, x, y, width: paneWidth, height: paneHeight, glY: height - y - paneHeight };
    });
}

/** DOM 坐标命中哪个窗格；越界或空尺寸返回 null。 */
export function directorQuadPaneAt(panes: DirectorQuadPane[], x: number, y: number): DirectorQuadPane | null {
    return panes.find((pane) => x >= pane.x && x < pane.x + pane.width && y >= pane.y && y < pane.y + pane.height) ?? null;
}
