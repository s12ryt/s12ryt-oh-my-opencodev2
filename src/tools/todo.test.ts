// TodoWrite 自帶工具測試（host 2.4.3 把 todowrite 列為實驗旗標、預設關閉；插件工具名為 TodoWrite，與 host 不同名以免喚醒 host 內建 Todo 側欄）
// L9 tempTodos / L11-L19 normalizeTodos / L20-L40 makeTodoTool：寫入 .omo-v2/todos/<sessionID>.json、結果形狀、空清單 / L41-L49 檔名安全與損壞檔案
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadTodos, makeTodoTool, normalizeTodos, removeTodos, saveTodos } from "./todo";

const tempTodos = () => join(mkdtempSync(join(tmpdir(), "omo-todo-")), "todos");

describe("TodoWrite tool", () => {
  test("drops items without text content and maps an unknown status to pending", () => {
    expect(normalizeTodos([{ content: "a", status: "in_progress" }, { content: "b", status: "weird" }, { content: 1 }, null, "x"])).toEqual([
      { content: "a", status: "in_progress" },
      { content: "b", status: "pending" },
    ]);
    expect(normalizeTodos(undefined)).toEqual([]);
  });

  test("stores the list per session and returns the same summary shape as the host tool", async () => {
    const dir = tempTodos();
    const tool = makeTodoTool(dir);
    expect(tool.name).toBe("TodoWrite");
    const todos = [
      { content: "write tests", status: "completed" },
      { content: "ship it", status: "in_progress" },
      { content: "later", status: "pending" },
    ];
    const result = await tool.execute({ todos }, { sessionID: "ses_1" });
    expect(result.content).toBe('Todos updated: 1/3 completed, 1 in progress, 1 pending. In progress: ["ship it"]');
    expect("output" in result).toBe(false);
    expect("title" in result).toBe(false);
    expect(result.metadata).toEqual({ todos });
    expect(JSON.parse(readFileSync(join(dir, "ses_1.json"), "utf8"))).toEqual(todos);
    expect(loadTodos(dir, "ses_1")).toEqual(todos);
    expect(loadTodos(dir, "ses_other")).toBeUndefined();
    const cleared = await tool.execute({ todos: [] }, { sessionID: "ses_1" });
    expect(cleared.content).toBe("Todos cleared");
    removeTodos(dir, "ses_1");
    expect(existsSync(join(dir, "ses_1.json"))).toBe(false);
  });

  test("makes session ids filename-safe and treats an unreadable file as absent", () => {
    const dir = tempTodos();
    saveTodos(dir, "a/b:c", [{ content: "x", status: "pending" }]);
    expect(existsSync(join(dir, "a_b_c.json"))).toBe(true);
    saveTodos(dir, "ses_1", []);
    writeFileSync(join(dir, "ses_1.json"), "{not json");
    expect(loadTodos(dir, "ses_1")).toBeUndefined();
  });
});
