// tk-command.test.ts — 驗證對象：
//   makeTkToggleCommands：每個功能一個 /tk:<feature>，輸入一次切換一次；不產生裸 /tk    L12-L34
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFlagStore } from "./flags";
import { makeTkToggleCommands } from "./tk-command";

const delivery = {} as never;

describe("makeTkToggleCommands", () => {
  test("每個功能一個 /tk:<feature> 指令，輸入一次關、再輸一次開，不影響其他功能", async () => {
    const store = createFlagStore(join(mkdtempSync(join(tmpdir(), "omo-tk-")), "flags.json"));
    const replies: Array<{ id: string; text: string; delivery: unknown }> = [];
    const cmds = makeTkToggleCommands(store, async (id, text, del) => { replies.push({ id, text, delivery: del }); });
    expect(cmds.map((c) => c.name)).toEqual(["tk:inject", "tk:todoNudge"]);
    expect(cmds[0].description).toContain("inject");

    const inv = { sessionID: "s1", prompt: "/tk:inject", delivery };
    await cmds[0].execute(inv as never);
    expect(store.get("inject")).toBe(false);
    expect(replies[0]).toEqual({ id: "s1", text: "inject: off", delivery });
    await cmds[0].execute(inv as never);
    expect(store.get("inject")).toBe(true);
    expect(replies[1].text).toBe("inject: on");
    expect(store.get("todoNudge")).toBe(true);
  });
});

  test("沒有裸 /tk 指令：名稱全部是 tk:<feature>，輸入 /tk 只剩功能候選", () => {
    const cmds = makeTkToggleCommands(createFlagStore(join(mkdtempSync(join(tmpdir(), "omo-tk-")), "flags.json")), async () => {});
    expect(cmds.map((c) => c.name)).toEqual(["tk:inject", "tk:todoNudge"]);
    expect(cmds.map((c) => c.name).every((n) => /^tk:\w+$/.test(n))).toBe(true);
  });
