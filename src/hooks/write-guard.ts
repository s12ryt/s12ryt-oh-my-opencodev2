// A6 writeExistingFileGuard：寫入已存在且本 session 未讀過的檔案時拒絕
// L11-L14 型別與 filePathOf
// L16-L36 createWriteGuard：noteRead / checkWrite 依 sessionID 隔離（R5，Map<sessionID, Set<路徑>>）、clear / size 供 session.deleted 清理
// L38-L53 attachWriteGuard：execute.before（read 記錄、write 檢查）+ execute.after（write 成功記錄）
import { existsSync } from "node:fs";
import { resolve } from "node:path";

export type HookLike = {
  hook(name: "execute.before" | "execute.after", fn: (e: any) => void): Promise<{ dispose(): void }>;
};

type Event = { tool?: string; status?: string; sessionID?: string; input?: { filePath?: unknown } };

const filePathOf = (e: Event) => (typeof e.input?.filePath === "string" ? e.input.filePath : undefined);
const sessionOf = (e: Event) => e.sessionID ?? "";

export function createWriteGuard() {
  const seen = new Map<string, Set<string>>();
  const bucket = (sessionID: string) => {
    let s = seen.get(sessionID);
    if (!s) seen.set(sessionID, (s = new Set()));
    return s;
  };
  return {
    noteRead(filePath: string, sessionID = "") {
      bucket(sessionID).add(resolve(filePath));
    },
    checkWrite(filePath: string, sessionID = "") {
      const p = resolve(filePath);
      if (seen.get(sessionID)?.has(p) || !existsSync(p)) return;
      throw new Error(`write refused: "${p}" already exists but was not read in this session; read it first`);
    },
    clear(sessionID: string) {
      seen.delete(sessionID);
    },
    size() {
      return seen.size;
    },
  };
}

export type WriteGuard = ReturnType<typeof createWriteGuard>;

export async function attachWriteGuard(tool: HookLike) {
  const guard = createWriteGuard();
  const before = await tool.hook("execute.before", (e) => {
    const p = filePathOf(e);
    if (p === undefined) return;
    if (e.tool === "read") guard.noteRead(p, sessionOf(e));
    if (e.tool === "write") guard.checkWrite(p, sessionOf(e));
  });
  const after = await tool.hook("execute.after", (e) => {
    const p = filePathOf(e);
    if (e.tool === "write" && e.status === "completed" && p !== undefined) guard.noteRead(p, sessionOf(e));
  });
  return Object.assign(() => {
    before.dispose();
    after.dispose();
  }, { guard });
}
