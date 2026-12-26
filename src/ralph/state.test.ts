// ralph-loop 狀態檔測試（原版 frontmatter 格式）
// 索引：L9-L11 暫存目錄 / L13-L44 寫出再讀回 / L46-L71 相容原版寫出的檔 / L73-L77 未啟用的狀態 / L79-L85 缺檔或不完整回 null / L87-L100 clearRalphState
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clearRalphState, readRalphState, writeRalphState } from "./state";

const dir = mkdtempSync(join(tmpdir(), "ralph-state-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("ralph loop state file", () => {
  test("writes the original frontmatter format and reads it back", () => {
    const file = join(dir, "roundtrip.md");
    const state = {
      active: true,
      iteration: 3,
      max_iterations: 7,
      completion_promise: "DONE",
      initial_completion_promise: "DONE",
      started_at: "2026-12-26T00:00:00.000Z",
      prompt: "ship it",
      session_id: "ses_1",
      strategy: "continue" as const,
    };
    writeRalphState(file, state);
    expect(readFileSync(file, "utf8")).toBe(
      [
        "---",
        "active: true",
        "iteration: 3",
        "max_iterations: 7",
        'completion_promise: "DONE"',
        'initial_completion_promise: "DONE"',
        'started_at: "2026-12-26T00:00:00.000Z"',
        'session_id: "ses_1"',
        'strategy: "continue"',
        "---",
        "ship it",
        "",
      ].join("\n"),
    );
    expect(readRalphState(file)).toEqual(state);
  });

  test("reads a state file written by the original plugin", () => {
    const file = join(dir, "original.md");
    writeFileSync(
      file,
      [
        "---",
        "active: true",
        "iteration: 2",
        'completion_promise: "VERIFIED"',
        'started_at: "2026-12-25T10:00:00.000Z"',
        'session_id: "ses_9"',
        "---",
        "Do the thing",
        "",
      ].join("\n"),
    );
    expect(readRalphState(file)).toEqual({
      active: true,
      iteration: 2,
      max_iterations: 100,
      completion_promise: "VERIFIED",
      started_at: "2026-12-25T10:00:00.000Z",
      prompt: "Do the thing",
      session_id: "ses_9",
    });
  });

  test("keeps an inactive state readable", () => {
    const file = join(dir, "inactive.md");
    writeFileSync(file, '---\nactive: false\niteration: 4\ncompletion_promise: "DONE"\n---\nprompt\n');
    expect(readRalphState(file)).toMatchObject({ active: false, iteration: 4, completion_promise: "DONE", prompt: "prompt" });
  });

  test("returns null for a missing, incomplete or corrupted file", () => {
    expect(readRalphState(join(dir, "missing.md"))).toBeNull();
    writeFileSync(join(dir, "corrupt.md"), "not frontmatter at all");
    expect(readRalphState(join(dir, "corrupt.md"))).toBeNull();
    writeFileSync(join(dir, "partial.md"), "---\nactive: true\n---\nno iteration\n");
    expect(readRalphState(join(dir, "partial.md"))).toBeNull();
  });

  test("clearRalphState removes the file", () => {
    const file = join(dir, "clear.md");
    clearRalphState(file);
    writeRalphState(file, {
      active: true,
      iteration: 1,
      max_iterations: 100,
      completion_promise: "DONE",
      started_at: "2026-12-26T00:00:00.000Z",
      prompt: "ship it",
    });
    clearRalphState(file);
    expect(existsSync(file)).toBe(false);
  });
});
