// A1 hashline edit：覆蓋內建 edit（omo hashlineReadEnhancer 行為）
// A7 editErrorRecovery：not found 時以寬鬆比對（忽略空白 / EOL 差異）復原一次
// L12-L17 stripHashline：oldString 每行皆帶 `N: ` 前綴時移除前綴
// L19-L27 applyEdit：回傳 {content} 或 {error}
// L43-L67 makeEditTool：讀檔 → applyEdit →（not found → relaxedEdit）→ 寫檔，失敗拋錯

import { readFileSync, writeFileSync } from "node:fs";
import { relaxedEdit } from "../hooks/recovery";

export type EditResult = { content: string; error?: undefined } | { error: string; content?: undefined };

export function stripHashline(text: string): string {
  const lines = text.split("\n");
  const body = lines.filter((l) => l.trim() !== "");
  if (!body.length || !body.every((l) => /^\s*\d+:/.test(l))) return text;
  return lines.map((l) => l.replace(/^\s*\d+: ?/, "")).join("\n");
}

export function applyEdit(content: string, oldString: string, newString: string, replaceAll: boolean): EditResult {
  const old = stripHashline(oldString);
  if (!old) return { error: "oldString must not be empty" };
  // R6：indexOf 迴圈單次掃描計數（不配置 split 陣列）
  let count = 0;
  for (let i = content.indexOf(old); i >= 0; i = content.indexOf(old, i + old.length)) count++;
  if (count === 0) return { error: `oldString not found in file: ${JSON.stringify(old).slice(0, 80)}` };
  if (count > 1 && !replaceAll) return { error: `multiple matches (${count}) of oldString; add more context or set replaceAll` };
  const first = content.indexOf(old);
  const next = replaceAll ? content.split(old).join(newString) : content.slice(0, first) + newString + content.slice(first + old.length);
  return { content: next };
}

export interface EditInput {
  filePath: string;
  oldString: string;
  newString: string;
  replaceAll?: boolean;
}

export interface EditTool {
  name: string;
  description: string;
  input: object;
  execute(input: EditInput, context: unknown): Promise<{ title: string; output: string; metadata: Record<string, unknown> }>;
}

export function makeEditTool(): EditTool {
  return {
    name: "edit",
    description: "對檔案做精確字串替換；oldString 可直接貼 read 輸出的 `N: ` 行號前綴",
    input: {
      type: "object",
      properties: { filePath: { type: "string" }, oldString: { type: "string" }, newString: { type: "string" }, replaceAll: { type: "boolean" } },
      required: ["filePath", "oldString", "newString"],
    },
    async execute(input) {
      const before = readFileSync(input.filePath, "utf8");
      const r = applyEdit(before, input.oldString, input.newString, input.replaceAll === true);
      if (r.error && r.error.startsWith("oldString not found")) {
        const relaxed = relaxedEdit(before, input.oldString, input.newString);
        if (relaxed !== undefined) {
          writeFileSync(input.filePath, relaxed);
          return { title: input.filePath, output: `Edited ${input.filePath} (relaxed match: whitespace/EOL differences ignored)`, metadata: { filePath: input.filePath, diff: relaxed, relaxed: true } };
        }
      }
      if (r.error || r.content === undefined) throw new Error(r.error ?? "edit failed");
      writeFileSync(input.filePath, r.content);
      return { title: input.filePath, output: `Edited ${input.filePath}`, metadata: { filePath: input.filePath, diff: r.content } };
    },
  };
}
