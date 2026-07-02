import { M1AssetWorkbench } from "@/components/studio/m1-asset-workbench";
import { m1SeedAssetLibrary } from "@/lib/zhiying/asset-fixtures";

export default function StudioPage() {
  return <M1AssetWorkbench initialLibrary={m1SeedAssetLibrary} />;
}
