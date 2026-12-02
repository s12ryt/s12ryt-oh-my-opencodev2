// A3 bashFileReadGuard（omo B 群）
// L7-L18   catTargets：無 cat 字眼直接回空（R11）；有則取 cat 的檔案參數（略過選項、管道 / ; / && 切斷、去引號）
// L20-L31  createBashGuard：回傳 (input) => void，大檔 throw 並建議改用 read
// L35-L38  attachBashGuard：掛 tool hook execute.before（tool === "bash"）
import { statSync } from "node:fs";

export function catTargets(command: string): string[] {
  if (!/\bcat\b/.test(command)) return [];
  const out: string[] = [];
  for (const seg of command.split(/\||;|&&/)) {
    let tokens: string[] = seg.trim().match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
    while (tokens[0] === "sudo") tokens = tokens.slice(1);
    if (tokens[0] !== "cat") continue;
    for (const tok of tokens.slice(1)) if (!tok.startsWith("-")) out.push(tok.replace(/^["']|["']$/g, ""));
  }
  return out;
}

export function createBashGuard(maxBytes: number) {
  return (input: unknown): void => {
    const command = typeof input === "string" ? input : (input as { command?: unknown } | null)?.command;
    if (typeof command !== "string") return;
    for (const t of catTargets(command)) {
      let size: number;
      try { size = statSync(t).size; } catch { continue; }
      if (size > maxBytes)
        throw new Error(`bash cat refused: "${t}" is ${size} bytes (> ${maxBytes}); use the read tool instead`);
    }
  };
}

type HookLike = { hook(name: "execute.before", fn: (e: any) => void): Promise<{ dispose(): void }> };

export async function attachBashGuard(tool: HookLike, maxBytes: number) {
  const guard = createBashGuard(maxBytes);
  return tool.hook("execute.before", (e) => { if (e.tool === "bash") guard(e.input); });
}
