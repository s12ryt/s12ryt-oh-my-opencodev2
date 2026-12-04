/*
 * 檔頭標註（E1 注入，omo directoryAgentsInjector / directoryReadmeInjector / rulesInjector 精簡版）
 *  L14-L16  RULE_SOURCES / RULE_EXT / COPILOT_FILE：規則來源目錄（依優先順序）與副檔名
 *  L19-L31 findFilesUp：由 startDir 往上找同名檔，回傳顺序為根到葉
 *  L33-L43 walk / L44-L58 findRuleFiles：掃規則來源目錄，只收 .md / .mdc（R4 目錄 mtime 快取）
 *  L61-L86 parseRuleFrontmatter：簡易 YAML（單行、行內清單、縮排清單）+ body
 *  L89-L101 parseRuleFile（R4）：規則檔依 mtime / size 快取解析結果
 *  L104-L113 globToRegExp（R3 pattern 快取）/ L116-L124 shouldApplyRule：alwaysApply、glob 命中路徑或 basename、! 排除
 *  L127-L151 injectReadResult：附加 [Directory Context] [Project README] [Rule] 區塊，已注入者不重複
 *  L155-L167 attachInjectors：tool.execute.after 攔 read（讀寫 result.content：字串 / text part 陣列），受 store.get("inject") 控制，每 session 一個已注入集合；回傳 registration 附加 clear(sessionID)（R9）
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { resultText, setResultText } from "./hooks/result-text";

export const RULE_SOURCES = [".omo/rules", ".claude/rules", ".cursor/rules", ".github/instructions", ".sisyphus/rules"];
const RULE_EXT = /\.(md|mdc)$/;
const COPILOT_FILE = ".github/copilot-instructions.md";

export function findFilesUp(startDir: string, rootDir: string, filename: string): string[] {
  const root = resolve(rootDir);
  const found: string[] = [];
  let dir = resolve(startDir);
  for (;;) {
    const p = join(dir, filename);
    if (existsSync(p)) found.push(p);
    if (dir === root) break;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return found.reverse();
}

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir).sort()) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (RULE_EXT.test(entry)) out.push(p);
  }
}

const ruleFilesCache = new Map<string, { key: string; files: string[] }>();

export function findRuleFiles(rootDir: string): string[] {
  // R4：以來源目錄 mtime 為 key 快取掃描結果
  const dirs = RULE_SOURCES.map((s) => join(rootDir, s)).filter(existsSync);
  const copilot = join(rootDir, COPILOT_FILE);
  const stamp = (p: string) => { try { const st = statSync(p); return `${st.mtimeMs}:${st.size}`; } catch { return "x"; } };
  const key = dirs.map((d) => `${d}:${stamp(d)}|`).join("") + (existsSync(copilot) ? `c:${stamp(copilot)}` : "c:-");
  const hit = ruleFilesCache.get(rootDir);
  if (hit?.key === key) return hit.files;
  const out: string[] = [];
  for (const dir of dirs) walk(dir, out);
  if (existsSync(copilot)) out.push(copilot);
  ruleFilesCache.set(rootDir, { key, files: out });
  return out;
}

const unquote = (s: string) => s.trim().replace(/^["']|["']$/g, "");

export function parseRuleFrontmatter(text: string): { metadata: Record<string, string | string[]>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return { metadata: {}, body: text };
  const metadata: Record<string, string | string[]> = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    const [, key, raw] = kv;
    if (raw.trim().startsWith("[")) {
      metadata[key] = raw.trim().slice(1, -1).split(",").map((s) => unquote(s)).filter(Boolean);
      continue;
    }
    if (/^["'][^"']*["']\s*,\s*["']/.test(raw.trim())) {
      metadata[key] = raw.trim().split(/,\s*(?=["'])/).map(unquote);
      continue;
    }
    const items: string[] = [];
    while (i + 1 < lines.length && /^\s+-\s+/.test(lines[i + 1])) items.push(unquote(lines[++i].replace(/^\s+-\s+/, "")));
    metadata[key] = items.length ? items : unquote(raw);
  }
  return { metadata, body: m[2] };
}

export type ParsedRule = { metadata: Record<string, string | string[]>; body: string };
const ruleCache = new Map<string, { key: string; value: ParsedRule }>();

// R4：規則檔依 mtime / size 快取 frontmatter 解析結果
export function parseRuleFile(path: string): ParsedRule {
  let key = "";
  try {
    const st = statSync(path);
    key = `${st.mtimeMs}:${st.size}`;
  } catch { /* 讀不到就重解析 */ }
  const hit = ruleCache.get(path);
  if (hit && hit.key === key) return hit.value;
  const value = parseRuleFrontmatter(readFileSync(path, "utf8"));
  ruleCache.set(path, { key, value });
  return value;
}

const globCache = new Map<string, RegExp>();

export function globToRegExp(pattern: string): RegExp {
  // R3：同 pattern 共用 RegExp（無 g 旗標，test 無狀態）
  let re = globCache.get(pattern);
  if (re) return re;
  const esc = pattern.replace(/\*\*\//g, "\u0000").replace(/\*\*/g, "\u0001").replace(/\*/g, "\u0002").replace(/\?/g, "\u0003")
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\u0000/g, "(?:.*/)?").replace(/\u0001/g, ".*").replace(/\u0002/g, "[^/]*").replace(/\u0003/g, ".");
  re = new RegExp(`^${esc}$`);
  globCache.set(pattern, re);
  return re;
}

export function shouldApplyRule(metadata: Record<string, string | string[]>, relPath: string): string | undefined {
  if (String(metadata.alwaysApply) === "true") return "alwaysApply";
  const patterns = [metadata.globs, metadata.paths, metadata.applyTo].flatMap((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]));
  const rel = relPath.split(sep).join("/");
  const base = basename(rel);
  const hit = (p: string) => { const re = globToRegExp(p); return re.test(rel) || re.test(base); };
  if (patterns.some((p) => p.startsWith("!") && hit(p.slice(1)))) return undefined;
  const positive = patterns.find((p) => !p.startsWith("!") && hit(p));
  return positive ? `glob: ${positive}` : undefined;
}

export function injectReadResult(input: { rootDir: string; filePath: string; text: string; injected: Set<string> }): { text: string; injected: string[] } {
  const { rootDir, filePath, injected } = input;
  const added: string[] = [];
  let text = input.text;
  const append = (path: string, header: string) => {
    try {
      text += `\n\n${header}\n${readFileSync(path, "utf8")}`;
      injected.add(path);
      added.push(path);
    } catch { /* 讀不到就跳過 */ }
  };
  const dir = dirname(filePath);
  for (const p of findFilesUp(dir, rootDir, "AGENTS.md")) if (!injected.has(p)) append(p, `[Directory Context: ${p}]`);
  for (const p of findFilesUp(dir, rootDir, "README.md")) if (!injected.has(p)) append(p, `[Project README: ${p}]`);
  for (const p of findRuleFiles(rootDir)) {
    if (injected.has(p)) continue;
    const { metadata, body } = parseRuleFile(p);
    const reason = shouldApplyRule(metadata, relative(rootDir, filePath));
    if (!reason) continue;
    const rel = relative(rootDir, p).split(sep).join("/");
    text += `\n\n[Rule: ${rel}]\n[Match: ${reason}]\n${body}`;
    injected.add(p);
    added.push(p);
  }
  return { text, injected: added };
}

export async function attachInjectors(tool: { hook(name: "execute.after", fn: (e: any) => void): Promise<{ dispose(): void }> }, store: { get(key: string): boolean }, options: { rootDir: string }) {
  const perSession = new Map<string, Set<string>>();
  const registration = await tool.hook("execute.after", (e) => {
    if (e.tool !== "read" || e.status !== "completed") return;
    const readText = resultText(e.result);
    if (readText === undefined || typeof e.input?.filePath !== "string") return;
    if (!store.get("inject")) return;
    let set = perSession.get(e.sessionID);
    if (!set) perSession.set(e.sessionID, (set = new Set()));
    setResultText(e.result, injectReadResult({ rootDir: options.rootDir, filePath: e.input.filePath, text: readText, injected: set }).text);
  });
  return Object.assign(registration, { clear: (sessionID: string) => perSession.delete(sessionID) });
}
