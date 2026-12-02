// F 自動更新檢查（omo autoUpdateChecker 精簡版）：只檢查 npm 相依套件、只通知不安裝
// 功能位置：
// L14-L17 型別
// L19-L20 DEFER_MS / FETCH_TIMEOUT_MS
// L22    distTagsUrl
// L26-L32 parsePackageSpec
// L34 parseVersion / L39-L49 isNewerVersion
// L51-L68 fetchLatestVersion
// L70-L79 collectPluginPackages
// L81-L90 checkUpdates
// L92-L95 formatUpdateNotice
// L97    UpdateEvent 型別（payload 在 data）/ L99-L137 attachUpdateCheck

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
export type PluginInfoLike = { source: { type: string; target?: string; version?: string } };
export type PackageRef = { name: string; version?: string };
export type UpdateResult = { name: string; current?: string; latest: string };

export const DEFER_MS = 5000;
export const FETCH_TIMEOUT_MS = 5000;

export function distTagsUrl(pkg: string): string {
  return `https://registry.npmjs.org/-/package/${pkg}/dist-tags`;
}

export function parsePackageSpec(spec: string): PackageRef | undefined {
  const s = spec.trim();
  if (!s || s.startsWith("./") || s.startsWith("../") || s.startsWith("file:")) return undefined;
  const i = s.lastIndexOf("@");
  if (i <= 0) return { name: s };
  return { name: s.slice(0, i), version: s.slice(i + 1) };
}

function parseVersion(v: string | undefined): number[] | undefined {
  const m = v && /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined;
}

export function isNewerVersion(current: string | undefined, latest: string): boolean | "unknown" {
  const cur = parseVersion(current);
  if (!cur) return "unknown";
  if (/^\d+\.\d+\.\d+-/.test(latest)) return false;
  const lat = parseVersion(latest);
  if (!lat) return "unknown";
  for (let i = 0; i < 3; i++) {
    if (lat[i] !== cur[i]) return lat[i] > cur[i];
  }
  return false;
}

export async function fetchLatestVersion(
  pkg: string,
  fetchImpl: FetchLike = fetch,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<string | undefined> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(distTagsUrl(pkg), { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { latest?: unknown };
    return typeof data.latest === "string" ? data.latest : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export function collectPluginPackages(infos: PluginInfoLike[]): PackageRef[] {
  const out: PackageRef[] = [];
  for (const info of infos) {
    if (info.source.type !== "package") continue;
    const spec = parsePackageSpec(info.source.target ?? "");
    if (!spec) continue;
    out.push({ name: spec.name, version: spec.version ?? info.source.version });
  }
  return out;
}

export async function checkUpdates(options: { packages: PackageRef[]; fetchImpl?: FetchLike }): Promise<UpdateResult[]> {
  // R7：平行查詢，結果順序依 packages
  const checked = await Promise.all(
    options.packages.map(async (pkg) => {
      const latest = await fetchLatestVersion(pkg.name, options.fetchImpl);
      return latest && isNewerVersion(pkg.version, latest) === true ? { name: pkg.name, current: pkg.version, latest } : undefined;
    }),
  );
  return checked.filter((r) => r !== undefined) as UpdateResult[];
}

export function formatUpdateNotice(results: UpdateResult[]): string {
  const lines = results.map((r) => `- ${r.name}: ${r.current ?? "?"} -> ${r.latest}`);
  return ["[update available]", ...lines, "(run `opencode plugin add <name>@latest` or update the version in opencode.json)"].join("\n");
}

export type UpdateEvent = { type: string; data?: Record<string, any>; properties?: Record<string, any> };

export function attachUpdateCheck(args: {
  event: { subscribe(opts?: { signal?: AbortSignal }): AsyncIterable<UpdateEvent> };
  pluginList: () => Promise<PluginInfoLike[]>;
  notify: (sessionID: string, text: string) => Promise<unknown>;
  options?: { deferMs?: number; fetchImpl?: FetchLike; log?: (message: string) => void };
}): () => void {
  const { event, pluginList, notify, options = {} } = args;
  const controller = new AbortController();
  let scheduled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  (async () => {
    try {
      for await (const e of event.subscribe({ signal: controller.signal })) {
        if (controller.signal.aborted) return;
        if (scheduled || e.type !== "session.created") continue;
        const p = e.data ?? e.properties ?? {};
        if (p.parentID ?? p.info?.parentID) continue;
        const sessionID = p.sessionID ?? p.info?.id;
        scheduled = true;
        timer = setTimeout(async () => {
          try {
            if (controller.signal.aborted) return;
            const results = await checkUpdates({ packages: collectPluginPackages(await pluginList()), fetchImpl: options.fetchImpl });
            if (results.length && sessionID) await notify(sessionID, formatUpdateNotice(results));
          } catch (err) {
            options.log?.(String(err));
          }
        }, options.deferMs ?? DEFER_MS);
        timer.unref?.();
      }
    } catch {
      return;
    }
  })();
  return () => {
    controller.abort();
    if (timer) clearTimeout(timer);
  };
}
