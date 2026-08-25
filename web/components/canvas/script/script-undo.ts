import { toast } from "@/components/ui/toast";
import type { ScriptNodeContentV2 } from "@/lib/zhiying/workflow-types";

/**
 * G14 删除类操作的撤销：先 emit next，toast 带「撤销」8 秒内恢复 prev 快照。
 * ponytail: 撤销即整包恢复 prev，若期间有其他编辑会一并回退（8s 窗口内可接受）。
 */
export function emitWithUndo(
  title: string,
  prev: ScriptNodeContentV2,
  next: ScriptNodeContentV2,
  emit: (content: ScriptNodeContentV2) => void,
): void {
  emit(next);
  toast.add({
    title,
    timeout: 8000,
    actionProps: { children: "撤销", onClick: () => emit(prev) },
  });
}
