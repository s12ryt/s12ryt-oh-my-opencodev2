// 功能索引（移植自 opencode-skillful 1.2.5：skill_find / skill_use / skill_resource + 頂掉內建 skill）：
// parseFrontmatter L18  scanSkills L27  findSkills L39  removeBuiltinSkill L47
// makeSkillTools L53（skill_find / skill_use / skill_resource，含路徑穿越拒絕）

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve, sep } from "node:path";

export type Skill = { name: string; description: string; path: string; dir: string };
export type SkillTool = {
  name: string;
  description: string;
  input: { type: "object"; properties: Record<string, unknown>; required?: string[] };
  execute(input: Record<string, any>, context: { sessionID: string }): Promise<{ title: string; output: string; metadata: Record<string, unknown> }>;
};
type Send = (sessionID: string, text: string) => Promise<unknown>;

const RESOURCE_TYPES = new Set(["scripts", "assets", "references"]);

export function parseFrontmatter(text: string): { metadata: Record<string, string>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return { metadata: {}, body: text };
  const metadata: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) metadata[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { metadata, body: m[2] };
}

export function scanSkills(dirs: string[]): Skill[] {
  const out: Skill[] = [];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const path = join(dir, ent.name, "SKILL.md");
      if (!existsSync(path)) continue;
      const { metadata, body } = parseFrontmatter(readFileSync(path, "utf8"));
      out.push({ name: metadata.name ?? ent.name, description: metadata.description ?? body.trim().split("\n")[0], path, dir: join(dir, ent.name) });
    }
  }
  return out;
}

// R8：每個 skill 物件只算一次小寫名稱 / 描述（WeakMap 不阻止 GC）
const lowerCache = new WeakMap<Skill, { n: string; d: string }>();
const lowerOf = (s: Skill) => {
  let v = lowerCache.get(s);
  if (!v) lowerCache.set(s, (v = { n: s.name.toLowerCase(), d: s.description.toLowerCase() }));
  return v;
};

export function findSkills(skills: Skill[], query: string | string[]) {
  const terms = (Array.isArray(query) ? query : [query]).map((q) => q.toLowerCase());
  const hits = skills.filter((s) => {
    const { n, d } = lowerOf(s);
    return terms.some((q) => n.includes(q) || d.includes(q));
  });
  return { query, skills: hits.map(({ name, description }) => ({ name, description })), summary: { total: skills.length, matches: hits.length } };
}

export function removeBuiltinSkill(event: { tools: Record<string, unknown> }): void {
  delete event.tools.skill;
}

export function makeSkillTools(skills: Skill[], send: Send): SkillTool[] {
  const byName = new Map(skills.map((s) => [s.name, s]));
  const skill_find: SkillTool = {
    name: "skill_find",
    description: "Search for skills using natural query syntax",
    input: { type: "object", properties: { query: { type: ["string", "array"], items: { type: "string" } } }, required: ["query"] },
    async execute(input) {
      return { title: "skill_find", output: JSON.stringify(findSkills(skills, input.query)), metadata: {} };
    },
  };
  const skill_use: SkillTool = {
    name: "skill_use",
    description: "Load one or more skills into the chat. Provide an array of skill names to load them as user messages.",
    input: { type: "object", properties: { skill_names: { type: "array", items: { type: "string" } } }, required: ["skill_names"] },
    async execute(input, context) {
      const loaded: string[] = [];
      const not_found: string[] = [];
      for (const name of input.skill_names ?? []) {
        const skill = byName.get(name);
        if (!skill) { not_found.push(name); continue; }
        loaded.push(name);
        await send(context.sessionID, readFileSync(skill.path, "utf8"));
      }
      return { title: "skill_use", output: JSON.stringify({ loaded, not_found }), metadata: { loaded, not_found } };
    },
  };
  const skill_resource: SkillTool = {
    name: "skill_resource",
    description: "Read a resource file from a skill.",
    input: { type: "object", properties: { skill_name: { type: "string" }, relative_path: { type: "string" } }, required: ["skill_name", "relative_path"] },
    async execute(input, context) {
      const skill = byName.get(input.skill_name);
      if (!skill) throw new Error(`Skill not found: ${input.skill_name}`);
      const target = resolve(skill.dir, input.relative_path);
      if (target !== skill.dir && !target.startsWith(skill.dir + sep)) throw new Error(`Resource path "${input.relative_path}" is outside skill directory`);
      const type = input.relative_path.split("/")[0];
      if (!RESOURCE_TYPES.has(type)) throw new Error(`Unknown resource type: ${type}`);
      const content = readFileSync(target, "utf8");
      await send(context.sessionID, content);
      const resource_mimetype = /\.(md|mdc)$/i.test(target) ? "text/markdown" : "text/plain";
      return { title: "skill_resource", output: JSON.stringify({ result: "Resource injected successfully", resource_path: input.relative_path, resource_mimetype }), metadata: {} };
    },
  };
  return [skill_find, skill_use, skill_resource];
}
