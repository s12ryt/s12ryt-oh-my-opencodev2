// 本地鏡像型別：@opencode/plugin 根未匯出 CommandDefinition / CommandInvocation（定義在 dist/promise/command.d.ts）
// L5  CommandInvocation：/stop-continuation、/ralph-loop、/cancel-ralph 的 execute 入參形狀
// L6  CommandDefinition：指令定義（name / description / execute）
// L7  Reply：指令回覆函式（sessionID、文字、delivery）
export type CommandInvocation = { sessionID: string; prompt: unknown; delivery: unknown };
export type CommandDefinition = { name: string; description?: string; execute(input: CommandInvocation): Promise<void> };
export type Reply = (sessionID: string, text: string, delivery: CommandInvocation["delivery"]) => Promise<void>;
