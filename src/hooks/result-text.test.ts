// result-text 測試：V2 execute.after hook 讀寫 result.content（字串 / host 正規化後的 text part 陣列）
// L7-L18 resultText：字串 / 陣列讀取、非純文字回 undefined  L20-L29 setResultText：沿用原本形狀寫回
import { describe, expect, test } from "bun:test";
import { resultText, setResultText } from "./result-text";

describe("resultText", () => {
  test("reads a plain string and joins text parts", () => {
    expect(resultText({ content: "body" })).toBe("body");
    expect(resultText({ content: [{ type: "text", text: "a" }, { type: "text", text: "b" }] })).toBe("a\nb");
  });
  test("returns undefined for missing or non-text content", () => {
    expect(resultText()).toBeUndefined();
    expect(resultText({ content: [] })).toBeUndefined();
    expect(resultText({ content: [{ type: "file", uri: "x.png" }] })).toBeUndefined();
    expect(resultText({ content: [{ type: "text" }] })).toBeUndefined();
  });
});

describe("setResultText", () => {
  test("keeps the shape it was given", () => {
    const s: { content?: unknown } = { content: "a" };
    setResultText(s, "b");
    expect(s.content).toBe("b");
    const a: { content?: unknown } = { content: [{ type: "text", text: "a" }, { type: "text", text: "c" }] };
    setResultText(a, "b");
    expect(a.content).toEqual([{ type: "text", text: "b" }]);
  });
});
