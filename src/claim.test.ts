// claim.test.ts — claimOnce：跨實例單次宣告
// L12-L18 首次取得 / 同 key 拒絕 / 其他 key 獨立   L19-L24 過期後可再取得
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claimOnce } from "./claim";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const dir = () => join(mkdtempSync(join(tmpdir(), "omo-claim-")), "nested");

describe("claimOnce", () => {
  test("first caller wins, the same key is refused until ttl passes, other keys are independent", () => {
    const d = dir();
    expect(claimOnce(d, "s1", 40)).toBe(true);
    expect(claimOnce(d, "s1", 40)).toBe(false);
    expect(claimOnce(d, "s2", 40)).toBe(true);
  });
  test("expired claims can be taken again", async () => {
    const d = dir();
    expect(claimOnce(d, "s1", 20)).toBe(true);
    await sleep(40);
    expect(claimOnce(d, "s1", 20)).toBe(true);
  });
});