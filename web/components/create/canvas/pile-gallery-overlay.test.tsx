/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import type { NodeGroup, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { emitPileOpen, PILE_MEMBER_OPEN_EVENT, PILE_SEND_AGENT_EVENT } from "../hooks/canvas-pile-actions";
import { PileGalleryMount } from "./pile-gallery-overlay";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const node = (id: `node_${string}`, kind: "image" | "video" | "text" = "image"): WorkflowNode =>
  ({ id, kind, title: `标题 ${id}`, box: { x: 0, y: 0, width: 100, height: 80 }, content: kind === "image" ? { kind: "image", url: `${id}.png` } : undefined }) as unknown as WorkflowNode;

const pile = (ids: WorkflowNodeId[]): NodeGroup => ({ id: "pile_1", title: "堆叠 1", nodeIds: ids, collapsed: true, kind: "pile" });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

function render(el: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(el));
  hosts.push({ host, root });
  return host;
}

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

function listen(name: string) {
  const events: CustomEvent[] = [];
  const listener = (event: Event) => events.push(event as CustomEvent);
  window.addEventListener(name, listener);
  return { events, detach: () => window.removeEventListener(name, listener) };
}

test("PILE_OPEN → 画廊浮层列出成员；点成员发 member-open 并收浮层", () => {
  const nodes = [node("node_a"), node("node_b", "video"), node("node_c", "text")];
  const members = listen(PILE_MEMBER_OPEN_EVENT);
  render(<PileGalleryMount groups={[pile(nodes.map((item) => item.id))]} nodeMap={new Map(nodes.map((item) => [item.id, item]))} onGroupAction={vi.fn()} />);
  expect(document.querySelector("[data-pile-gallery]")).toBeNull();

  act(() => emitPileOpen("pile_1"));
  const gallery = document.querySelector("[data-pile-gallery]");
  expect(gallery).not.toBeNull();
  const tiles = [...document.querySelectorAll<HTMLElement>("[data-pile-member]")];
  expect(tiles.length).toBe(3);

  act(() => tiles[1]!.click());
  expect(members.events.length).toBe(1);
  assert.deepEqual(members.events[0]!.detail, { groupId: "pile_1", nodeId: "node_b" });
  expect(document.querySelector("[data-pile-gallery]")).toBeNull();
  members.detach();
});

test("画廊「整堆送Agent」发 send-agent 全量成员 id；「拆散」走 onGroupAction dissolve", () => {
  const nodes = [node("node_a"), node("node_b")];
  const onGroupAction = vi.fn();
  const sendAgent = listen(PILE_SEND_AGENT_EVENT);
  render(<PileGalleryMount groups={[pile(nodes.map((item) => item.id))]} nodeMap={new Map(nodes.map((item) => [item.id, item]))} onGroupAction={onGroupAction} />);
  act(() => emitPileOpen("pile_1"));

  const byText = (text: string) => {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent?.includes(text));
    assert(button, `button ${text} missing`);
    return button;
  };
  act(() => byText("整堆送Agent").click());
  assert.deepEqual(sendAgent.events[0]?.detail, { nodeIds: ["node_a", "node_b"] });

  act(() => emitPileOpen("pile_1"));
  act(() => byText("拆散").click());
  expect(onGroupAction).toHaveBeenCalledWith("pile_1", "dissolve");
  sendAgent.detach();
});

test("堆被解散/撤销后（groups 不再含该 pile）画廊自动收", () => {
  const nodes = [node("node_a"), node("node_b")];
  const groups = [pile(nodes.map((item) => item.id))];
  const host = render(<PileGalleryMount groups={groups} nodeMap={new Map(nodes.map((item) => [item.id, item]))} />);
  act(() => emitPileOpen("pile_1"));
  expect(document.querySelector("[data-pile-gallery]")).not.toBeNull();
  const root = hosts.at(-1)!.root;
  act(() => root.render(<PileGalleryMount groups={[]} nodeMap={new Map(nodes.map((item) => [item.id, item]))} />));
  expect(host.ownerDocument.querySelector("[data-pile-gallery]")).toBeNull();
});
