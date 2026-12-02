// R8 findSkills 小寫索引：同一 skill 物件重複查詢時不重複計算 toLowerCase（名稱 / 描述 getter 計數）
// L8-L20 兩次 findSkills 後 name / description 各只被讀取一次；結果與原始語意相同（名稱或描述命中）
import { describe, expect, test } from "bun:test";
import { findSkills, type Skill } from "./skill-tools";

describe("findSkills lowercase index", () => {
  test("lowercases name / description once per skill object", () => {
    let nameLower = 0;
    let descLower = 0;
    const counting = (text: string, onLower: () => void) => ({ toString: () => text, toLowerCase: () => (onLower(), text.toLowerCase()) });
    const s = { name: counting("Alpha", () => nameLower++), description: counting("Run the ALPHA script", () => descLower++) } as unknown as Skill;
    const skills = [s];
    expect(findSkills(skills, "alpha").summary.matches).toBe(1);
    expect(findSkills(skills, "nothing").summary.matches).toBe(0);
    expect(findSkills(skills, ["run"]).summary.matches).toBe(1);
    expect(nameLower).toBe(1);
    expect(descLower).toBe(1);
  });
});
