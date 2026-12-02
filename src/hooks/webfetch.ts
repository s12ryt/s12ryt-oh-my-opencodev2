// A5 webfetchRedirectGuard：跨源 3xx 一律拒絕，同源可跟隨（≤ maxHops）
// L10-L15 isCrossOriginRedirect：protocol 或 host 不同即跨源
// L17-L42 makeWebfetchTool：redirect: "manual" 逐跳檢查；回 { title, output, metadata }
import type { ReadTool } from "../tools/read";

export type FetchLike = (input: URL, init: { redirect: "manual" }) => Promise<Response>;

export function isCrossOriginRedirect(from: string, location: string): boolean {
  const a = new URL(from);
  const b = new URL(location, a);
  return a.protocol !== b.protocol || a.host !== b.host;
}

export function makeWebfetchTool(fetchImpl: FetchLike = fetch as FetchLike, maxHops = 5) {
  return {
    name: "webfetch",
    description: "抓取 URL 內容；跨網域重新導向會被拒絕",
    input: {
      type: "object",
      properties: { url: { type: "string" }, format: { type: "string" } },
      required: ["url"],
    },
    async execute(input: { url: string; format?: string }) {
      let url = new URL(input.url);
      for (let hop = 0; ; hop++) {
        const res = await fetchImpl(url, { redirect: "manual" });
        if (res.status >= 300 && res.status < 400) {
          const location = res.headers.get("location");
          if (!location) throw new Error(`webfetch redirect without Location from ${url.href}`);
          const next = new URL(location, url);
          if (isCrossOriginRedirect(url.href, next.href)) {
            throw new Error(`webfetch blocked cross-origin redirect: ${url.href} -> ${next.href}`);
          }
          if (hop + 1 >= maxHops) throw new Error(`webfetch too many redirects (>${maxHops})`);
          url = next;
          continue;
        }
        return { title: url.href, output: await res.text(), metadata: { url: url.href, status: res.status } };
      }
    },
  } satisfies ReadTool<{ url: string; format?: string }>;
}
