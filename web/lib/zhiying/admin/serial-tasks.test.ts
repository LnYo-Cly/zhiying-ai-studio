import assert from "node:assert/strict";
import { test } from "vitest";

import { currentEpisodeIndex, type EpisodeTask } from "./serial-tasks";

function episode(index: number, status: string): EpisodeTask {
  return {
    taskId: `ep:proj:${index}`,
    projectId: "proj",
    episodeIndex: index,
    status,
    phase: "media",
    progress: { succeeded: 0, failed: 0, open: 0, total: 0 },
  };
}

test("current episode is the lowest unfinished index", () => {
  assert.equal(currentEpisodeIndex([episode(1, "done"), episode(2, "running"), episode(3, "open")]), 2);
});

test("done and cancelled episodes are finished", () => {
  assert.equal(currentEpisodeIndex([episode(1, "cancelled"), episode(2, "review")]), 2);
});

test("no current episode when the season is finished or empty", () => {
  assert.equal(currentEpisodeIndex([episode(1, "done"), episode(2, "cancelled")]), null);
  assert.equal(currentEpisodeIndex([]), null);
});
