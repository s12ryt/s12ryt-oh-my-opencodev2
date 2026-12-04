// tools/todo.ts — 插件自帶 TodoWrite（host 2.4.3 把 todowrite 列為實驗旗標 todo，預設不註冊；取名 TodoWrite 是為了與 host 不同名：host 內建 Todo 側欄只認 name === "todowrite" 的呼叫紀錄，不會被插件喚醒）
// 功能索引：
//   L11  TODO_STATUSES；L13 normalizeTodos：清洗清單（丟掉無字串 content 的項目、未知 status → pending）
//   L22-L45 todoFile / saveTodos / loadTodos / removeTodos：以 session 為單位存 <專案>/.omo-v2/todos/<sessionID>.json
//   L47-L56 summarizeTodos：結果文字，放在 content（比照 host：「Todos updated: 1/3 completed, …」/「Todos cleared」）
//   L58-L82 makeTodoTool(dir)：TodoWrite 工具（即 todowrite；結果回 { content, metadata }，未宣告 output schema 不可回 output）（input { todos: [{ content, status }] }）
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Todo } from "../todo-continuation";

export const TODO_STATUSES = ["pending", "in_progress", "completed", "cancelled"] as const;

export function normalizeTodos(input: unknown): Todo[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((item) => {
    if (!item || typeof item !== "object" || typeof item.content !== "string") return [];
    const status = TODO_STATUSES.includes(item.status) ? item.status : "pending";
    return [{ ...item, status }];
  });
}

function todoFile(dir: string, sessionID: string): string {
  return join(dir, sessionID.replace(/[^\w.-]/g, "_") + ".json");
}

export function saveTodos(dir: string, sessionID: string, todos: unknown): Todo[] {
  const list = normalizeTodos(todos);
  mkdirSync(dir, { recursive: true });
  writeFileSync(todoFile(dir, sessionID), JSON.stringify(list));
  return list;
}

export function loadTodos(dir: string, sessionID: string): Todo[] | undefined {
  const file = todoFile(dir, sessionID);
  if (!existsSync(file)) return undefined;
  try {
    return normalizeTodos(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return undefined;
  }
}

export function removeTodos(dir: string, sessionID: string): void {
  rmSync(todoFile(dir, sessionID), { force: true });
}

export function summarizeTodos(todos: Todo[]): string {
  if (todos.length === 0) return "Todos cleared";
  const count = (status: string) => todos.filter((t) => t.status === status).length;
  const parts = [`${count("completed")}/${todos.length} completed`];
  for (const status of ["in_progress", "pending", "cancelled"]) {
    if (count(status)) parts.push(`${count(status)} ${status.replace("_", " ")}`);
  }
  const active = todos.filter((t) => t.status === "in_progress").map((t) => t.content);
  return "Todos updated: " + parts.join(", ") + "." + (active.length ? ` In progress: ${JSON.stringify(active)}` : "");
}

export function makeTodoTool(dir: string) {
  return {
    name: "TodoWrite",
    description:
      "Update the todo list of this session (the todowrite tool). Always send the complete list; each item has a content and a status (pending, in_progress, completed, cancelled). Use it for multi-step work and skip it for single-step tasks.",
    input: {
      type: "object",
      properties: {
        todos: {
          type: "array",
          items: {
            type: "object",
            properties: { content: { type: "string" }, status: { type: "string", enum: TODO_STATUSES } },
            required: ["content"],
          },
        },
      },
      required: ["todos"],
    },
    async execute(input: { todos?: unknown }, context: { sessionID: string }) {
      const todos = saveTodos(dir, context.sessionID, input.todos);
      return { content: summarizeTodos(todos), metadata: { todos } };
    },
  };
}
