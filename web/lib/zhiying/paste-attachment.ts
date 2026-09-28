import type { AgentSendAttachment } from "./studio-agent/types";
import { createProjectAsset, uploadProjectAssetFile } from "./library-asset-api";

/** 粘贴图片懒升级为项目资产：createProjectAsset(reference_image) + 文件上传 → asset 引用附件。 */
export async function uploadPasteImageAttachment(projectId: string, file: File): Promise<AgentSendAttachment> {
  const fileName = file.name || `paste-${Date.now()}.png`;
  const asset = await createProjectAsset(projectId, {
    type: "reference_image",
    name: fileName,
    metadata: { role: "paste-attachment" },
  });
  await uploadProjectAssetFile(projectId, asset.assetId, file, fileName, "original");
  return { kind: "asset", assetId: asset.assetId, label: fileName };
}
