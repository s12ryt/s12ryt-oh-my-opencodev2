// ralph-loop 狀態檔（原版 .sisyphus/ralph-loop.local.md 的 frontmatter 格式）讀寫。
// 索引：L6-L7 預設值 / L9-L19 RalphState / L21 unquote / L23-L32 parseFrontmatter / L34-L56 readRalphState / L58-L84 writeRalphState / L86-L94 clearRalphState
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const DEFAULT_MAX_ITERATIONS = 100;
export const DEFAULT_COMPLETION_PROMISE = "DONE";

export type RalphState = {
  active: boolean;
  iteration: number;
  max_iterations: number;
  completion_promise: string;
  initial_completion_promise?: string;
  started_at: string;
  prompt: string;
  session_id?: string;
  strategy?: "reset" | "continue";
};

const unquote = (value: string | undefined) => value?.replace(/^["']|["']$/g, "") || undefined;

function parseFrontmatter(text: string) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return undefined;
  const data: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const at = line.indexOf(":");
    if (at > 0) data[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return { data, body: text.slice(match[0].length) };
}

export function readRalphState(file: string): RalphState | null {
  try {
    if (!existsSync(file)) return null;
    const parsed = parseFrontmatter(readFileSync(file, "utf8"));
    if (!parsed || parsed.data.active === undefined || parsed.data.iteration === undefined) return null;
    const iteration = Number(parsed.data.iteration);
    if (Number.isNaN(iteration)) return null;
    const strategy = unquote(parsed.data.strategy);
    return {
      active: parsed.data.active === "true",
      iteration,
      max_iterations: parsed.data.max_iterations ? Number(parsed.data.max_iterations) || DEFAULT_MAX_ITERATIONS : DEFAULT_MAX_ITERATIONS,
      completion_promise: unquote(parsed.data.completion_promise) || DEFAULT_COMPLETION_PROMISE,
      initial_completion_promise: unquote(parsed.data.initial_completion_promise),
      started_at: unquote(parsed.data.started_at) || new Date().toISOString(),
      prompt: parsed.body.trim(),
      session_id: unquote(parsed.data.session_id),
      strategy: strategy === "reset" || strategy === "continue" ? strategy : undefined,
    };
  } catch {
    return null;
  }
}

export function writeRalphState(file: string, s: RalphState): boolean {
  try {
    mkdirSync(dirname(file), { recursive: true });
    const quoted = (value: string) => `"${value}"`;
    writeFileSync(
      file,
      [
        "---",
        `active: ${s.active}`,
        `iteration: ${s.iteration}`,
        `max_iterations: ${s.max_iterations}`,
        `completion_promise: ${quoted(s.completion_promise)}`,
        ...(s.initial_completion_promise ? [`initial_completion_promise: ${quoted(s.initial_completion_promise)}`] : []),
        `started_at: ${quoted(s.started_at)}`,
        ...(s.session_id ? [`session_id: ${quoted(s.session_id)}`] : []),
        ...(s.strategy ? [`strategy: ${quoted(s.strategy)}`] : []),
        "---",
        s.prompt,
        "",
      ].join("\n"),
      "utf-8",
    );
    return true;
  } catch {
    return false;
  }
}

export function clearRalphState(file: string): boolean {
  try {
    if (!existsSync(file)) return false;
    unlinkSync(file);
    return true;
  } catch {
    return false;
  }
}
