// hooks/result-text.ts — V2 工具結果文字讀寫
// host 2.4.3 在 execute.after hook 之前把字串 content 正規化成 [{ type: "text", text }]（exe 的 sC），
// hook 收到的 result.content 可能是字串或 text part 陣列 → 統一經這裡讀寫
// L10-L17 resultText：取出純文字；非純文字（檔案 part / 空陣列 / 沒有 content）回 undefined
// L19-L22 setResultText：寫回文字並沿用原本形狀（陣列 → [{ type: "text", text }]；其餘 → 字串）
type Part = { type: string; text?: unknown };
export type TextResult = { content?: unknown };

/** 讀出工具結果的純文字 */
export function resultText(result?: TextResult): string | undefined {
  const c = result?.content;
  if (typeof c === "string") return c;
  if (Array.isArray(c) && c.length > 0 && c.every((p: Part) => p?.type === "text" && typeof p.text === "string")) {
    return c.map((p: Part) => p.text).join("\n");
  }
  return undefined;
}

/** 寫回工具結果的文字 */
export function setResultText(result: TextResult, text: string): void {
  result.content = Array.isArray(result.content) ? [{ type: "text", text }] : text;
}
