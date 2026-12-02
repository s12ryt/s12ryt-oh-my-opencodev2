// R6 applyEdit 單次掃描：保護重構後的行為——newString 中的 $& / $1 / $$ 需原樣插入、多匹配計數正確
// L8-L16 newString 代換符號原樣插入（單一匹配與 replaceAll）
// L18-L25 多匹配計數正確（含大內容）
import { describe, expect, test } from "bun:test";
import { applyEdit } from "./edit";

describe("applyEdit single scan", () => {
  test("inserts $& / $1 / $$ in newString literally", () => {
    const one = applyEdit("a b a", "b", "$& $1 $$", false);
    expect(one.content).toBe("a $& $1 $$ a");
    const all = applyEdit("a b a b", "b", "$$", true);
    expect(all.content).toBe("a $$ a $$");
  });

  test("counts matches correctly and stops early", () => {
    const content = "x".repeat(200_000) + "\nneedle\n" + "y".repeat(200_000) + "\nneedle\nneedle\n";
    const r = applyEdit(content, "needle", "n", false);
    expect(r.error).toMatch(/multiple matches \(3\)/);
    expect(applyEdit(content, "absent", "n", false).error).toMatch(/not found/);
  });
});
