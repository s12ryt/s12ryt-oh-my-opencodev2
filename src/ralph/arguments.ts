// ralph-loop 指令參數解析（原版 parseRalphLoopArguments 邏輯逐字移植）。
// 索引：L3 DEFAULT_PROMPT / L5-L10 RalphLoopArguments / L12-L28 parseRalphLoopArguments / L30-L32 commandArguments
export const DEFAULT_PROMPT = "Complete the task as instructed";

export type RalphLoopArguments = {
  prompt: string;
  maxIterations?: number;
  completionPromise?: string;
  strategy?: "reset" | "continue";
};

export function parseRalphLoopArguments(raw: string): RalphLoopArguments {
  const taskMatch = raw.match(/^(["'])(.+?)\1/);
  const promptCandidate = taskMatch?.[2] ?? (raw.startsWith("--") ? "" : (raw.split(/\s+--/)[0]?.trim() ?? ""));
  const prompt = promptCandidate || DEFAULT_PROMPT;
  const maxIterationMatch = raw.match(/--max-iterations=(\d+)/i);
  const completionPromiseQuoted = raw.match(/--completion-promise=(["'])(.+?)\1/i);
  const completionPromiseUnquoted = raw.match(/--completion-promise=([^\s"']+)/i);
  const completionPromise = completionPromiseQuoted?.[2] ?? completionPromiseUnquoted?.[1];
  const strategyMatch = raw.match(/--strategy=(reset|continue)/i);
  const strategyValue = strategyMatch?.[1]?.toLowerCase();
  return {
    prompt,
    maxIterations: maxIterationMatch ? Number.parseInt(maxIterationMatch[1], 10) : undefined,
    completionPromise,
    strategy: strategyValue === "reset" || strategyValue === "continue" ? strategyValue : undefined,
  };
}

export function commandArguments(text: string, name: string): string {
  return text.replace(new RegExp(`^\\s*/?${name}\\b\\s*`), "").trim();
}
