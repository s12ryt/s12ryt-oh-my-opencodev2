// ralph-loop 指令參數解析測試（原版 parseRalphLoopArguments 邏輯）
// 索引：L7-L12 引號任務與旗標 / L14-L21 未加引號的完成承諾 / L23-L36 只給旗標或空字串時的預設任務 / L38-L45 未知策略與非數字上限 / L48-L54 commandArguments
import { describe, expect, test } from "bun:test";
import { DEFAULT_PROMPT, commandArguments, parseRalphLoopArguments } from "./arguments";

describe("parseRalphLoopArguments", () => {
  test("takes the quoted task and reads the flags", () => {
    const parsed = parseRalphLoopArguments(
      '"ship the fix" --completion-promise=FINISHED --max-iterations=5 --strategy=RESET',
    );
    expect(parsed).toEqual({ prompt: "ship the fix", maxIterations: 5, completionPromise: "FINISHED", strategy: "reset" });
  });

  test("reads an unquoted completion promise and the unquoted task", () => {
    expect(parseRalphLoopArguments("fix the bug --completion-promise=ALL_DONE")).toEqual({
      prompt: "fix the bug",
      maxIterations: undefined,
      completionPromise: "ALL_DONE",
      strategy: undefined,
    });
  });

  test("falls back to the default task when only flags or nothing is given", () => {
    expect(parseRalphLoopArguments("--max-iterations=3")).toEqual({
      prompt: DEFAULT_PROMPT,
      maxIterations: 3,
      completionPromise: undefined,
      strategy: undefined,
    });
    expect(parseRalphLoopArguments("")).toEqual({
      prompt: DEFAULT_PROMPT,
      maxIterations: undefined,
      completionPromise: undefined,
      strategy: undefined,
    });
  });

  test("ignores an unknown strategy and a non-numeric iteration cap", () => {
    expect(parseRalphLoopArguments("task --strategy=loop --max-iterations=many")).toMatchObject({
      prompt: "task",
      maxIterations: undefined,
      strategy: undefined,
    });
  });
});

describe("commandArguments", () => {
  test("strips the leading command name", () => {
    expect(commandArguments("/ralph-loop fix the login flow", "ralph-loop")).toBe("fix the login flow");
  });

  test("keeps a prompt that already excludes the command name", () => {
    expect(commandArguments("  fix the login flow  ", "ralph-loop")).toBe("fix the login flow");
  });
});
