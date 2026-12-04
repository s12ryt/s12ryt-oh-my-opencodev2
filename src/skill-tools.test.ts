// 功能索引：
// parseFrontmatter / scanSkills / findSkills / removeBuiltinSkill / makeSkillTools 的測試
// L12-L25 fixture（建立 alpha / beta 兩個 skill）  L27-L31 parseFrontmatter
// L33-L40 scanSkills / findSkills  L42-L45 removeBuiltinSkill
// L47-L72 makeSkillTools（skill_use / skill_find / skill_resource / 路徑穿越 / 未知 skill）

import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findSkills, makeSkillTools, parseFrontmatter, removeBuiltinSkill, scanSkills, type Skill } from "./skill-tools";

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), "omo-skills-"));
  const alpha = join(root, "alpha");
  mkdirSync(alpha, { recursive: true });
  writeFileSync(join(alpha, "SKILL.md"), "---\nname: alpha\ndescription: Does alpha things\n---\n# Alpha\nRun the alpha script.");
  mkdirSync(join(alpha, "scripts"), { recursive: true });
  writeFileSync(join(alpha, "scripts", "run.sh"), "echo alpha\n");
  const beta = join(root, "beta");
  mkdirSync(beta, { recursive: true });
  writeFileSync(join(beta, "SKILL.md"), "no frontmatter here");
  writeFileSync(join(root, "notes.txt"), "not a skill");
  return root;
}

describe("parseFrontmatter", () => {
  test("splits frontmatter metadata from body and falls back to whole text", () => {
    const parsed = parseFrontmatter("---\nname: a\ndescription: Does A\n---\nbody text");
    expect(parsed.metadata).toEqual({ name: "a", description: "Does A" });
    expect(parsed.body).toBe("body text");
    expect(parseFrontmatter("plain")).toEqual({ metadata: {}, body: "plain" });
  });
});

describe("scanSkills / findSkills", () => {
  test("scans <dir>/*/SKILL.md, names from frontmatter or folder, ignores other files and missing dirs", () => {
    const root = fixture();
    const skills = scanSkills([root, join(root, "missing")]);
    expect(skills.map((s: Skill) => s.name).sort()).toEqual(["alpha", "beta"]);
    const alpha = skills.find((s: Skill) => s.name === "alpha")!;
    expect(alpha.description).toBe("Does alpha things");
    expect(alpha.path).toBe(join(root, "alpha", "SKILL.md"));
    expect(alpha.dir).toBe(join(root, "alpha"));
  });

  test("finds skills by case-insensitive substring in name or description", () => {
    const root = fixture();
    const skills = scanSkills([root]);
    const hit = findSkills(skills, "DOES ALPHA");
    expect(hit.skills.map((s) => s.name)).toEqual(["alpha"]);
    expect(hit.summary).toEqual({ total: 2, matches: 1 });
    expect(findSkills(skills, ["nothing", "beta"]).skills.map((s) => s.name)).toEqual(["beta"]);
  });
});

describe("removeBuiltinSkill", () => {
  test("deletes only event.tools.skill", () => {
    const event = { tools: { skill: { name: "skill" }, read: { name: "read" } } };
    removeBuiltinSkill(event as never);
    expect(event.tools.skill).toBeUndefined();
    expect(event.tools.read).toBeDefined();
  });
});

describe("makeSkillTools", () => {
  test("registers three object-input tools", () => {
    const tools = makeSkillTools([], async () => undefined);
    expect(tools.map((t) => t.name)).toEqual(["skill_find", "skill_use", "skill_resource"]);
    for (const t of tools) expect(t.input.type).toBe("object");
  });

  test("skill_use sends each found skill body to the session and reports not_found", async () => {
    const skills = scanSkills([fixture()]);
    const sent: Array<[string, string]> = [];
    const tools = makeSkillTools(skills, async (id, text) => { sent.push([id, text]); });
    const use = tools.find((t) => t.name === "skill_use")!;
    const r = await use.execute({ skill_names: ["alpha", "zzz"] }, { sessionID: "s1" } as never);
    expect(sent.length).toBe(1);
    expect(sent[0][0]).toBe("s1");
    expect(sent[0][1]).toContain("Run the alpha script.");
    expect(JSON.parse(r.content)).toEqual({ loaded: ["alpha"], not_found: ["zzz"] });
    expect("output" in r).toBe(false);
  });

  test("skill_find returns matches as JSON", async () => {
    const tools = makeSkillTools(scanSkills([fixture()]), async () => undefined);
    const find = tools.find((t) => t.name === "skill_find")!;
    const r = await find.execute({ query: "beta" }, { sessionID: "s1" } as never);
    expect(JSON.parse(r.content).skills.map((s: { name: string }) => s.name)).toEqual(["beta"]);
    expect("output" in r).toBe(false);
  });

  test("skill_resource injects scripts/* content and refuses traversal or unknown skill", async () => {
    const skills = scanSkills([fixture()]);
    const sent: string[] = [];
    const tools = makeSkillTools(skills, async (_id, text) => { sent.push(text); });
    const res = tools.find((t) => t.name === "skill_resource")!;
    const ok = await res.execute({ skill_name: "alpha", relative_path: "scripts/run.sh" }, { sessionID: "s1" } as never);
    expect(JSON.parse(ok.content).resource_path).toBe("scripts/run.sh");
    expect("output" in ok).toBe(false);
    expect(sent[0]).toContain("echo alpha");
    await expect(res.execute({ skill_name: "alpha", relative_path: "scripts/../../notes.txt" }, { sessionID: "s1" } as never))
      .rejects.toThrow(/outside skill directory/);
    await expect(res.execute({ skill_name: "nope", relative_path: "scripts/run.sh" }, { sessionID: "s1" } as never))
      .rejects.toThrow(/Skill not found/);
  });
});
