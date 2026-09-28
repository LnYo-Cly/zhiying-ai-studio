import { buildEdge, getWorkflowNode } from "./workflow-graph";
import { createNodeFromTemplate, getDirectorExportPosition } from "./workflow-node-factory";
import type { WorkflowDocument, WorkflowEdgeId, WorkflowNode, WorkflowNodeId } from "./workflow-types";

/**
 * 3D 导演台「应用到镜头」物化的渲染输出节点（3D-D）。
 *
 * preview/depth/normal 是普通可变 image 节点：同一镜头重复 apply 时原位更新
 * content.url，不制造第二份节点；result 边只表 provenance（导演节点 → 渲染输出）。
 * clayVideo 不走这里——它是不可变归档，走 appendDirectorVideoExport。
 *
 * 幂等查找两级：shot.previewNodeId/depthNodeId/normalNodeId 指针为主；
 * 指针丢失时以 config 三元组（sourceDirectorNodeId + directorShotId + directorRenderType）兜底。
 */

export type DirectorRenderType = "preview" | "depth" | "normal";

const RENDER_LABEL: Record<DirectorRenderType, string> = {
    preview: "构图",
    depth: "深度",
    normal: "法线",
};

export type UpsertDirectorRenderNodeResult = {
    workflow: WorkflowDocument;
    nodeId?: WorkflowNodeId;
    edgeId?: WorkflowEdgeId;
    /** true = 新建节点；false = 原位更新或未执行。 */
    appended: boolean;
};

export function upsertDirectorRenderNode(
    workflow: WorkflowDocument,
    directorNodeId: WorkflowNodeId,
    input: {
        shotId: string;
        shotName: string;
        renderType: DirectorRenderType;
        storageUri: string;
        fileName: string;
        exportedAt?: string;
    }
): UpsertDirectorRenderNodeResult {
    const director = getWorkflowNode(workflow, directorNodeId);
    const storageUri = input.storageUri.trim();
    if (!director || director.kind !== "director" || !storageUri) return { workflow, appended: false };

    const existing = findDirectorRenderNode(workflow, director, input.shotId, input.renderType);
    if (existing) {
        const updated = updateRenderNode(existing, input, storageUri);
        const missingEdge = !workflow.edges.some(
            (edge) => edge.source.nodeId === directorNodeId && edge.target.nodeId === existing.id && edge.kind === "result"
        );
        return {
            workflow: {
                ...workflow,
                updatedAt: new Date().toISOString(),
                nodes: workflow.nodes.map((node) => (node.id === existing.id ? updated : node)),
                ...(missingEdge ? { edges: [...workflow.edges, renderEdge(directorNodeId, existing.id)] } : {}),
            },
            nodeId: existing.id,
            appended: false,
        };
    }

    const renderCount = workflow.nodes.filter((node) => node.config.sourceDirectorNodeId === directorNodeId).length;
    const label = RENDER_LABEL[input.renderType];
    const node = createNodeFromTemplate("image", getDirectorExportPosition(workflow, director, renderCount), {
        title: `${input.shotName || "镜头"} · ${label}`,
        subtitle: "3D 导演台渲染输出",
        summary: `${label}视图渲染帧，重新应用同一镜头时原位更新。`,
        detail: input.fileName,
        preview: { kind: "image", assets: [storageUri], caption: `${label}渲染` },
        status: "success",
        config: {
            provider: "3D 导演台",
            directorRenderType: input.renderType,
            sourceDirectorNodeId: directorNodeId,
            directorShotId: input.shotId,
            storageUri,
            exportedAt: input.exportedAt ?? new Date().toISOString(),
        },
        content: { kind: "image", status: "completed", url: storageUri },
    });

    return {
        workflow: {
            ...workflow,
            updatedAt: new Date().toISOString(),
            nodes: [...workflow.nodes, node],
            edges: [...workflow.edges, renderEdge(directorNodeId, node.id)],
        },
        nodeId: node.id,
        appended: true,
    };
}

function findDirectorRenderNode(workflow: WorkflowDocument, director: WorkflowNode, shotId: string, renderType: DirectorRenderType): WorkflowNode | undefined {
    const shot = director.directorScene?.scene.shots.find((item) => item.id === shotId);
    const pointerId = renderType === "preview" ? shot?.previewNodeId : renderType === "depth" ? shot?.depthNodeId : shot?.normalNodeId;
    const byPointer = pointerId ? getWorkflowNode(workflow, pointerId as WorkflowNodeId) : undefined;
    if (byPointer?.kind === "image") return byPointer;
    return workflow.nodes.find(
        (node) => node.kind === "image"
            && node.config.directorRenderType === renderType
            && node.config.sourceDirectorNodeId === director.id
            && node.config.directorShotId === shotId
    );
}

function updateRenderNode(node: WorkflowNode, input: { renderType: DirectorRenderType; storageUri: string; fileName: string; exportedAt?: string }, storageUri: string): WorkflowNode {
    const exportedAt = input.exportedAt ?? new Date().toISOString();
    return {
        ...node,
        detail: input.fileName || node.detail,
        preview: { ...node.preview, assets: [storageUri] },
        status: "success",
        config: { ...node.config, storageUri, exportedAt },
        content: { kind: "image", status: "completed", url: storageUri },
    };
}

function renderEdge(directorNodeId: WorkflowNodeId, nodeId: WorkflowNodeId) {
    return buildEdge(directorNodeId, nodeId, "result", "渲染输出", "3D 导演台渲染输出（原位更新）");
}
