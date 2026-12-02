// R7 checkUpdates 平行查詢：多個套件同時發出 fetch，結果順序依 packages 排序
// L8-L22 兩個套件並發（in-flight 峰值 2）且只回有新版者、順序固定
import { describe, expect, test } from "bun:test";
import { checkUpdates } from "./update-check";

describe("checkUpdates parallel", () => {
  test("fetches packages concurrently and keeps input order", async () => {
    let inflight = 0;
    let peak = 0;
    const latest: Record<string, string> = { a: "2.0.0", b: "0.10.0", c: "1.5.0" };
    const fetchImpl = (async (input: string) => {
      inflight++;
      peak = Math.max(peak, inflight);
      await new Promise((r) => setTimeout(r, 5));
      inflight--;
      const name = Object.keys(latest).find((k) => input.includes(`/${k}/`))!;
      return new Response(JSON.stringify({ latest: latest[name] }), { status: 200 });
    }) as never;
    const results = await checkUpdates({
      packages: [{ name: "a", version: "1.0.0" }, { name: "b", version: "0.10.0" }, { name: "c", version: "1.0.0" }],
      fetchImpl,
    });
    expect(peak).toBeGreaterThan(1);
    expect(results.map((r) => r.name)).toEqual(["a", "c"]);
  });
});
