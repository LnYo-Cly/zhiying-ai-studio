import { expect, test } from "vitest";
import { buildPortalEntryCards } from "./portal-entry-fixtures";
import type { ShowcaseBanner } from "./portal-api";

function banner(id: string, title: string): ShowcaseBanner {
  return { id, title, imageAssetId: `asset-${id}` } as ShowcaseBanner;
}

test("keeps normal banners and fills remaining slots with fixtures", () => {
  const cards = buildPortalEntryCards([banner("ban_ok", "3D 导演台")]);
  expect(cards.length).toBeGreaterThan(1);
  expect(cards[0].title).toBe("3D 导演台");
});
