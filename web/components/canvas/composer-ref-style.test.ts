import { describe, expect, test } from "vitest";

// light pure helpers mirrored from picker collection rules
function characterPickAssetId(character: {
  referenceImageIds: { front: string; side: string; back: string; expressions: string[]; poses: string[] };
}, refs: Array<{ id: string }>) {
  const candidateIds = [
    character.referenceImageIds.front,
    character.referenceImageIds.side,
    character.referenceImageIds.back,
    ...character.referenceImageIds.expressions,
    ...character.referenceImageIds.poses,
  ].filter(Boolean);
  return candidateIds.map((id) => refs.find((asset) => asset.id === id)?.id).find(Boolean);
}

function resolveStyleModel(constraints: string[] | undefined, models: Array<{ id: string }>, current: string) {
  if (!constraints?.length) return current;
  if (constraints.includes(current)) return current;
  return constraints.find((id) => models.some((model) => model.id === id)) ?? current;
}

describe("CMP-01 character asset pick", () => {
  test("prefers front reference image id", () => {
    const id = characterPickAssetId(
      {
        referenceImageIds: {
          front: "ref_front",
          side: "ref_side",
          back: "ref_back",
          expressions: [],
          poses: [],
        },
      },
      [{ id: "ref_side" }, { id: "ref_front" }],
    );
    expect(id).toBe("ref_front");
  });
});

describe("CMP-02 style model lock", () => {
  test("switches to first available constrained model", () => {
    expect(resolveStyleModel(["m_a", "m_b"], [{ id: "m_b" }, { id: "m_c" }], "m_c")).toBe("m_b");
  });
  test("keeps current when already constrained", () => {
    expect(resolveStyleModel(["m_a", "m_b"], [{ id: "m_a" }, { id: "m_b" }], "m_b")).toBe("m_b");
  });
});
