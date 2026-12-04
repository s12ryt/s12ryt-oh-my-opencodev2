// A2 toolOutputTruncator（omo B 群）
// L10-L15  TruncateLimits / TruncateResult 型別
// L17-L38  truncateOutput：依行數 / bytes 閾值截斷（行數以 indexOf 計數、只 split 前 maxLines 行，R14），完整輸出存檔並在結尾附路徑
// L39-L46  attachTruncator：掛 tool hook execute.after，改寫 result.content（字串 / text part 陣列）
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resultText, setResultText } from "./result-text";

export interface TruncateLimits { maxLines: number; maxBytes: number }
export interface TruncateResult { output: string; truncated: boolean; savedTo?: string }

let seq = 0;

export function truncateOutput(text: string, limits: TruncateLimits, saveDir?: string): TruncateResult {
  const body = text.replace(/\n$/, "");
  const bytes = Buffer.byteLength(text);
  let total = 1;
  for (let i = body.indexOf("\n"); i !== -1; i = body.indexOf("\n", i + 1)) total++;
  const tooManyLines = total > limits.maxLines;
  const tooManyBytes = bytes > limits.maxBytes;
  if (!tooManyLines && !tooManyBytes) return { output: text, truncated: false };

  let kept = tooManyLines ? body.split("\n", limits.maxLines).join("\n") : text;
  if (Buffer.byteLength(kept) > limits.maxBytes) kept = kept.slice(0, limits.maxBytes);

  let savedTo: string | undefined;
  let notice = `[output truncated: ${total} lines, ${bytes} bytes total`;
  if (saveDir) {
    mkdirSync(saveDir, { recursive: true });
    savedTo = join(saveDir, `tool-output-${Date.now()}-${seq++}.txt`);
    writeFileSync(savedTo, text);
    notice += `; full output saved to: ${savedTo}`;
  }
  return { output: `${kept}\n\n${notice}]`, truncated: true, savedTo };
}

type HookLike = { hook(name: "execute.after", fn: (e: any) => void): Promise<{ dispose(): void }> };

export async function attachTruncator(tool: HookLike, limits: TruncateLimits, saveDir: string) {
  return tool.hook("execute.after", (e) => {
    if (e.status !== "completed") return;
    const r = e.result;
    const text = resultText(r);
    if (text !== undefined) setResultText(r, truncateOutput(text, limits, saveDir).output);
  });
}
