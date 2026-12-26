// TodoWrite 自帶工具測試（host 2.4.3 把 todowrite 列為實驗旗標、預設關閉；插件工具名為 TodoWrite，與 host 不同名以免喚醒 host 內建 Todo 側欄）
// 索引：L10 tempTodos / L13-L20 normalizeTodos / L21-L43 工具結果與摘要 / L44-L58 session 儲存相容 / L59-L72 原子快照 / L73-L80 描述原文 / L81-L97 schema 與 priority
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadTodos, makeTodoTool, normalizeTodos, removeTodos, saveTodos } from "./todo";
import { TODOWRITE_DESCRIPTION } from "./todo-description";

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
    expect(JSON.parse(readFileSync(join(dir, "v2-c2VzXzE.json"), "utf8"))).toEqual(todos);
    expect(loadTodos(dir, "ses_1")).toEqual(todos);
    expect(loadTodos(dir, "ses_other")).toBeUndefined();
    const cleared = await tool.execute({ todos: [] }, { sessionID: "ses_1" });
    expect(cleared.content).toBe("Todos cleared");
    removeTodos(dir, "ses_1");
    expect(existsSync(join(dir, "ses_1.json"))).toBe(false);
  });

  test("keeps colliding unsafe session ids isolated and still reads their legacy sanitized files", () => {
    const dir = tempTodos();
    saveTodos(dir, "a/b:c", [{ content: "first", status: "pending" }]);
    saveTodos(dir, "a?b:c", [{ content: "second", status: "completed" }]);
    expect(loadTodos(dir, "a/b:c")?.[0].content).toBe("first");
    expect(loadTodos(dir, "a?b:c")?.[0].content).toBe("second");
    expect(readdirSync(dir).some((name) => name.startsWith("v2-") && name.endsWith(".json"))).toBe(true);
    writeFileSync(join(dir, "legacy_session.json"), JSON.stringify([{ content: "legacy", status: "pending" }]));
    expect(loadTodos(dir, "legacy/session")).toEqual([{ content: "legacy", status: "pending" }]);
    writeFileSync(join(dir, "ses_1.json"), "{not json");
    expect(loadTodos(dir, "ses_1")).toBeUndefined();
    removeTodos(dir, "a/b:c");
    expect(loadTodos(dir, "a?b:c")?.[0].content).toBe("second");
  });

  test("writes complete snapshots atomically without leaving temporary files", async () => {
    const dir = tempTodos();
    const first = [{ content: "done", status: "completed", id: "a", priority: "high" }];
    const second = [{ content: "next", status: "in_progress", id: "b", priority: "low" }];
    expect(saveTodos(dir, "ses_1", first)).toEqual(first);
    expect(saveTodos(dir, "ses_1", second)).toEqual(second);
    expect(loadTodos(dir, "ses_1")).toEqual(second);
    expect(JSON.parse(readFileSync(join(dir, "v2-c2VzXzE.json"), "utf8"))).toEqual(second);
    const output = makeTodoTool(dir);
    await output.execute({ todos: [] }, { sessionID: "ses_1" });
    expect(loadTodos(dir, "ses_1")).toEqual([]);
    expect(readdirSync(dir).some((name) => name.endsWith(".tmp"))).toBe(false);
  });

  test("uses the original todo-description-override text verbatim", () => {
    const description = makeTodoTool(tempTodos()).description;
    expect(description).toBe(TODOWRITE_DESCRIPTION);
    expect(description).toContain("## Todo Format (MANDATORY)");
    expect(description).toContain("One in_progress at a time");
    expect(description).toContain("`priority` is a string field");
  });

  test("requires content and status, accepts an optional priority and drops invalid values", () => {
    const item = makeTodoTool(tempTodos()).input.properties.todos.items;
    expect(item.required).toEqual(["content", "status"]);
    expect(item.properties.priority).toEqual({ type: "string", enum: ["high", "medium", "low"] });
    expect(
      normalizeTodos([
        { content: "a", priority: "high" },
        { content: "b", status: "completed", priority: "P0" },
        { content: "c", priority: 1 },
      ]),
    ).toEqual([
      { content: "a", status: "pending", priority: "high" },
      { content: "b", status: "completed" },
      { content: "c", status: "pending" },
    ]);
  });
});
