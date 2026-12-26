// todo.ts — todo 項目與續作用的計算
// 索引：L4 Todo / L6-L8 DONE_STATUSES / L9-L13 getIncompleteCount / L14-L18 hasIncompleteTodos / L19-L25 getTodoSnapshot

export type Todo = { content: string; status: string; id?: string; priority?: string };

const DONE_STATUSES = new Set(["completed", "cancelled", "blocked", "deleted"]);

/** 原版 getIncompleteCount：status 不在 DONE 中的數量。 */
export function getIncompleteCount(todos: Todo[]): number {
  return todos.filter((t) => !DONE_STATUSES.has(t.status)).length;
}

/** 原版 hasIncompleteTodos：只看 completed / cancelled。 */
export function hasIncompleteTodos(todos: Todo[]): boolean {
  return todos.some((t) => t.status !== "completed" && t.status !== "cancelled");
}

/** 原版 getTodoSnapshot：`id ?? content:priority`=status，依 key 排序後以 | 串接。 */
export function getTodoSnapshot(todos: Todo[]): string {
  return todos
    .map((t) => [t.id ?? `${t.content}:${t.priority}`, t.status] as const)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, status]) => `${key}=${status}`)
    .join("|");
}
