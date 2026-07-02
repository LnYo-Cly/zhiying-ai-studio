import {
  ASSET_LIBRARY_STORAGE_KEY,
  parseAssetLibrary,
  serializeAssetLibrary,
  type AssetLibrary,
} from "./asset-model";

export type AssetLibraryStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function loadAssetLibrary(storage: AssetLibraryStorage): AssetLibrary | null {
  return parseAssetLibrary(storage.getItem(ASSET_LIBRARY_STORAGE_KEY));
}

export function saveAssetLibrary(
  storage: AssetLibraryStorage,
  library: AssetLibrary,
  now = new Date()
): AssetLibrary {
  const nextLibrary = {
    ...library,
    updatedAt: now.toISOString(),
  } satisfies AssetLibrary;

  storage.setItem(ASSET_LIBRARY_STORAGE_KEY, serializeAssetLibrary(nextLibrary));
  return nextLibrary;
}

export function clearAssetLibrary(storage: AssetLibraryStorage) {
  storage.removeItem(ASSET_LIBRARY_STORAGE_KEY);
}
