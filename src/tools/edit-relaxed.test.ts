// 檔案：src/tools/edit-relaxed.test.ts（A7 editErrorRecovery）
// 功能索引：
//   L12-L15  匯入與 helper：暫存目錄 dir()
//   L17-L29  案例 1：檔案有行尾空白 / CRLF 時仍以寬鬆比對完成編輯，output 標示 relaxed
//   L30-L36  案例 2：寬鬆比對也無匹配 → 仍拋 oldString not found，檔案不變

import { describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { makeEditTool } from "./edit";

const dir = () => mkdtempSync(join(tmpdir(), "omo-edit-relaxed-"));

describe("edit tool relaxed recovery", () => {
  it("matches oldString when file has trailing spaces and CRLF", async () => {
    const p = join(dir(), "a.txt");
    writeFileSync(p, "a = 1;  \r\nb = 2;\r\n");
    const r = await makeEditTool().execute(
      { filePath: p, oldString: "a = 1;\nb = 2;", newString: "a = 10;\nb = 20;" } as never,
      {} as never,
    );
    expect(readFileSync(p, "utf8")).toBe("a = 10;\r\nb = 20;\r\n");
    expect(JSON.stringify(r)).toContain("relaxed");
  });

  it("still rejects when relaxed match finds nothing", async () => {
    const p = join(dir(), "b.txt");
    writeFileSync(p, "x\n");
    const call = makeEditTool().execute({ filePath: p, oldString: "nothing here", newString: "y" } as never, {} as never);
    await expect(call).rejects.toThrow("oldString not found");
    expect(readFileSync(p, "utf8")).toBe("x\n");
  });
});
