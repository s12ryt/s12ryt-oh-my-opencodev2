// tools/todo.ts — 插件自帶 TodoWrite（host 2.4.3 把 todowrite 列為實驗旗標 todo，預設不註冊；取名 TodoWrite 是為了與 host 不同名：host 內建 Todo 側欄只認 name === "todowrite" 的呼叫紀錄，不會被插件喚醒）
// 功能索引：
//   L14-L15 TODO_STATUSES / TODO_PRIORITIES；L17-L25 normalizeTodos：清洗清單（丟掉無字串 content 的項目、未知 status → pending、非法 priority 捨棄）
//   L27-L61 legacyTodoFile / todoFile / saveTodos / loadTodos / removeTodos：新檔為 v2-<base64url(sessionID)>.json（原子寫入、legacy sanitized 檔 fallback 讀取與安全清理）
//   L63-L76 summarizeTodos：結果文字（比照 host：「Todos updated: 1/3 completed, …」/「Todos cleared」），單次遍歷計數
//   L78-L105 makeTodoTool(dir)：TodoWrite 工具（描述 = 原版 todo-description-override 原文；input { todos: [{ content, status, priority? }] }；結果回 { content, metadata }）
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Todo } from "../continuation/todo";
import { TODOWRITE_DESCRIPTION } from "./todo-description";

export const TODO_STATUSES = ["pending", "in_progress", "completed", "cancelled"] as const;
export const TODO_PRIORITIES = ["high", "medium", "low"] as const;

export function normalizeTodos(input: unknown): Todo[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((item) => {
    if (!item || typeof item !== "object" || typeof item.content !== "string") return [];
    const status = TODO_STATUSES.includes(item.status) ? item.status : "pending";
    const { priority, ...rest } = item;
    return [{ ...rest, status, ...(TODO_PRIORITIES.includes(priority) ? { priority } : {}) }];
  });
}

const legacyTodoFile = (dir: string, sessionID: string) => join(dir, sessionID.replace(/[^\w.-]/g, "_") + ".json");

function todoFile(dir: string, sessionID: string): string {
  return join(dir, `v2-${Buffer.from(sessionID, "utf8").toString("base64url")}.json`);
}

export function saveTodos(dir: string, sessionID: string, todos: unknown): Todo[] {
  const list = normalizeTodos(todos);
  mkdirSync(dir, { recursive: true });
  const file = todoFile(dir, sessionID);
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(list));
    renameSync(tmp, file);
  } finally {
    rmSync(tmp, { force: true });
  }
  return list;
}

export function loadTodos(dir: string, sessionID: string): Todo[] | undefined {
  const file = existsSync(todoFile(dir, sessionID)) ? todoFile(dir, sessionID) : legacyTodoFile(dir, sessionID);
  if (!existsSync(file)) return undefined;
  try {
    return normalizeTodos(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return undefined;
  }
}

export function removeTodos(dir: string, sessionID: string): void {
  rmSync(todoFile(dir, sessionID), { force: true });
  // 舊 sanitized 路徑可能被不同 session 碰撞共享；只有 sessionID 本身已安全時才刪 legacy 檔。
  if (sessionID.replace(/[^\w.-]/g, "_") === sessionID) rmSync(legacyTodoFile(dir, sessionID), { force: true });
}

export function summarizeTodos(todos: Todo[]): string {
  if (todos.length === 0) return "Todos cleared";
  const counts: Record<string, number> = { completed: 0, in_progress: 0, pending: 0, cancelled: 0 };
  const active: string[] = [];
  for (const todo of todos) {
    if (todo.status in counts) counts[todo.status]++;
    if (todo.status === "in_progress") active.push(todo.content);
  }
  const parts = [`${counts.completed}/${todos.length} completed`];
  for (const status of ["in_progress", "pending", "cancelled"]) {
    if (counts[status]) parts.push(`${counts[status]} ${status.replace("_", " ")}`);
  }
  return "Todos updated: " + parts.join(", ") + "." + (active.length ? ` In progress: ${JSON.stringify(active)}` : "");
}

export function makeTodoTool(dir: string) {
  return {
    name: "TodoWrite",
    description: TODOWRITE_DESCRIPTION,
    input: {
      type: "object",
      properties: {
        todos: {
          type: "array",
          items: {
            type: "object",
            properties: {
              content: { type: "string" },
              status: { type: "string", enum: TODO_STATUSES },
              priority: { type: "string", enum: TODO_PRIORITIES },
            },
            required: ["content", "status"],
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
