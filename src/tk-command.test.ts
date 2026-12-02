// tk-command.test.ts — 驗證對象：
//   makeTkCommand：註冊名稱 /tk、status 回覆狀態、set 寫入 store、錯誤不改狀態      L20-L57
//   makeTkToggleCommands：每個功能一個 /tk:<feature>，輸入一次切換一次            L59-L80
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFlagStore } from "./flags";
import { makeTkCommand, makeTkToggleCommands } from "./tk-command";

const delivery = {} as never;
const run = async (text: string) => {
  const store = createFlagStore(join(mkdtempSync(join(tmpdir(), "omo-tk-")), "flags.json"));
  const replies: string[] = [];
  const cmd = makeTkCommand(store, async (_id, out) => { replies.push(out); });
  await cmd.execute({ sessionID: "s1", prompt: [{ type: "text", text }], delivery } as never);
  return { store, replies };
};

describe("makeTkCommand", () => {
  test("指令名為 tk 且有說明", async () => {
    const { replies } = await run("/tk status");
    const cmd = makeTkCommand(createFlagStore(join(mkdtempSync(join(tmpdir(), "omo-tk-")), "f.json")), async () => { replies.push("x"); });
    expect(cmd.name).toBe("tk");
    expect(typeof cmd.description).toBe("string");
  });

  test("/tk status 回覆每個功能狀態", async () => {
    const { replies } = await run("/tk status");
    expect(replies).toHaveLength(1);
    expect(replies[0]).toContain("inject");
    expect(replies[0]).toContain("todoNudge");
  });

  test("/tk <feature> off 寫入 store 並回覆", async () => {
    const { store, replies } = await run("/tk inject off");
    expect(store.get("inject")).toBe(false);
    expect(replies[0]).toContain("inject");
    expect(replies[0]).toContain("off");
  });

  test("/tk <feature> on 重新打開", async () => {
    const { store, replies } = await run("/tk inject on");
    expect(store.get("inject")).toBe(true);
    expect(replies[0]).toContain("on");
  });

  test("未知功能回覆錯誤且不改狀態", async () => {
    const { store, replies } = await run("/tk nope on");
    expect(replies[0]).toContain("unknown feature");
    expect(store.get("inject")).toBe(true);
  });

  test("prompt 不含 /tk 前綴也能解析", async () => {
    const { store } = await run("todoNudge off");
    expect(store.get("todoNudge")).toBe(false);
  });
});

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
