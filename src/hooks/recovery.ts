// A7 錯誤自動復原：JSON 修復、edit 寬鬆比對、未閉合註解檢查
// L10-L20 repairJson：有效不動；去圍欄 / 尾逗號後可 parse 則 repaired
// L22-L40 relaxedEdit：忽略 CRLF 與行尾空白比對，沿用 content EOL 與內行縮排
// L42-L46 unbalancedComment：略過字串 / 模板字串 / 行註解後計 /* 與 */
// L57-L80 attachRecovery：write .json 修復覆寫；write/edit 程式碼未閉合註解警告（讀寫 result.content）
import { readFileSync, writeFileSync } from "node:fs";
import type { HookLike } from "./write-guard";
import { resultText, setResultText } from "./result-text";

type Event = { tool?: string; status?: string; input?: { filePath?: unknown }; result?: { content?: unknown } };

const CODE_EXT = /\.(ts|tsx|js|jsx|css|c|cpp)$/;

export function repairJson(text: string): { text: string; repaired: boolean } {
  try {
    JSON.parse(text);
    return { text, repaired: false };
  } catch {}
  const stripped = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/, "")
    .replace(/,\s*([}\]])/g, "$1");
  try {
    JSON.parse(stripped);
    return { text: stripped, repaired: true };
  } catch {}
  return { text, repaired: false };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function relaxedEdit(content: string, oldString: string, newString: string): string | undefined {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const pattern = oldString
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => escapeRe(l.trim()) + "[ \t]*")
    .join("\\r?\\n[ \t]*");
  const m = content.match(new RegExp(pattern, "m"));
  if (!m || m.index === undefined) return undefined;
  const oldLines = m[0].split(/\r?\n/);
  const newLines = newString.replace(/\r\n/g, "\n").split("\n").map((l, i) => {
    if (i === 0 || /^\s/.test(l) || oldLines[i] === undefined) return l;
    return (oldLines[i].match(/^\s*/)![0]) + l;
  });
  return content.slice(0, m.index) + newLines.join(eol) + content.slice(m.index + m[0].length);
}

export function unbalancedComment(text: string): boolean {
  const code = text
    .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, "")
    .replace(/\/\/.*$/gm, "");
  return (code.match(/\/\*/g)?.length ?? 0) !== (code.match(/\*\//g)?.length ?? 0);
}

export async function attachRecovery(tool: HookLike) {
  return tool.hook("execute.after", (e: Event) => {
    const p = typeof e.input?.filePath === "string" ? e.input.filePath : undefined;
    const before = resultText(e.result);
    if (e.status !== "completed" || p === undefined || !e.result || before === undefined) return;
    const isJson = p.endsWith(".json");
    if (!isJson && !CODE_EXT.test(p)) return;
    let text: string;
    try {
      text = readFileSync(p, "utf8");
    } catch {
      return;
    }
    if (isJson) {
      const r = repairJson(text);
      if (r.repaired) {
        writeFileSync(p, r.text);
        setResultText(e.result, before + "\n[repaired invalid JSON: removed trailing commas / code fence]");
      }
    } else if (CODE_EXT.test(p) && unbalancedComment(text)) {
      setResultText(e.result, before + "\n[warning: unbalanced block comment in file]");
    }
  });
}
