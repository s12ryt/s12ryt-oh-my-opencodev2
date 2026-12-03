// src/tui.ts — TUI 入口（@opencode/plugin/tui）：側欄功能開關列 + Todo 清單（append；排在內建 Context、Limit、MCP 之後，比照 host 的 MCP / Todo 區塊）+ /omo 對話框 + /tk:<feature> 切換（TUI 端直接寫 flags.json、toast 回覆，不送訊息給 agent）
// L3-L10 imports / L12-L14 型別（Palette、Theme、paletteOf）/ L17-L37 featureSection / L39 TODO_SYMBOL + L40-L68 todoSection / L70 DialogUi + L72-L79 openFeatureDialog / L81-L153 入口
import { Plugin } from "@opencode/plugin/tui";
import { jsx } from "@opentui/solid/jsx-runtime";
import { createSignal } from "solid-js";
import { join } from "node:path";
import type { FeatureKey } from "./flags";
import { type Flags, readFlags, statusItems, toggleFlag, type StatusItem } from "./statusline";
import type { Todo } from "./todo-continuation";
import { loadTodos } from "./tools/todo";

type Palette = { text?: { base?: string; muted?: string; faint?: string; feedback?: { success?: { base?: string }; warning?: { base?: string } } } };
type Theme = Palette & { surface?: (name: string) => Palette | undefined };
const paletteOf = (theme: Theme | undefined): Palette =>
  (theme?.text?.base ? theme : typeof theme?.surface === "function" ? theme.surface("dialog") : theme) ?? {};

export function featureSection(o: {
  items: StatusItem[]; pal: Palette; open: boolean; count: number;
  onToggleHeader: () => void; onToggleItem: (key: FeatureKey) => void;
}) {
  const base = o.pal.text?.base;
  const muted = o.pal.text?.muted;
  const on = o.pal.text?.feedback?.success?.base;
  const header = jsx("box", { flexDirection: "row", gap: 1, onMouseDown: o.onToggleHeader, children: [
    jsx("text", { style: { fg: base }, children: o.open ? "▼" : "▶" }),
    jsx("text", { style: { fg: base }, children: [
      jsx("b", { children: "omo-v2" }),
      ...(o.open ? [] : [jsx("span", { style: { fg: muted }, children: ` (${o.count} on)` })]),
    ] }),
  ] });
  const rows = o.items.map((item) => jsx("box", { flexDirection: "row", gap: 1, minWidth: 0, onMouseUp: () => o.onToggleItem(item.key), children: [
    jsx("text", { flexShrink: 0, style: { fg: item.on ? on : muted }, children: "•" }),
    jsx("text", { style: { fg: base }, wrapMode: "none", truncate: true, flexGrow: 1, flexShrink: 1, minWidth: 0, children: jsx("b", { children: item.key }) }),
    jsx("text", { style: { fg: muted }, wrapMode: "none", flexShrink: 0, children: item.on ? "on" : "off" }),
  ] }));
  return jsx("box", { children: o.open ? [header, ...rows] : [header] });
}

const TODO_SYMBOL: Record<string, string> = { completed: "[✓]", in_progress: "[•]", cancelled: "[-]" };
export function todoSection(o: { todos: Todo[]; pal: Palette; open: boolean; onToggleHeader: () => void }) {
  const foldable = o.todos.length > 2;
  const remaining = o.todos.filter((t) => t.status === "pending" || t.status === "in_progress").length;
  const fgOf = (t: Todo) =>
    t.status === "in_progress" ? o.pal.text?.feedback?.warning?.base : t.status === "cancelled" ? o.pal.text?.faint : o.pal.text?.muted;
  const header = jsx("box", {
    flexDirection: "row", gap: 1, onMouseDown: () => { if (foldable) o.onToggleHeader(); },
    children: [
      ...(foldable ? [jsx("text", { style: { fg: o.pal.text?.base }, children: o.open ? "▼" : "▶" })] : []),
      jsx("text", {
        style: { fg: o.pal.text?.base },
        children: [
          jsx("b", { children: "Todo" }),
          ...(foldable && !o.open ? [jsx("span", { style: { fg: o.pal.text?.muted }, children: ` (${remaining} remaining)` })] : []),
        ],
      }),
    ],
  });
  const rows = (foldable && !o.open ? [] : o.todos).map((t) =>
    jsx("box", {
      flexDirection: "row", gap: 0,
      children: [
        jsx("text", { flexShrink: 0, style: { fg: fgOf(t) }, children: TODO_SYMBOL[t.status] ?? "[ ]" }),
        jsx("text", { flexGrow: 1, wrapMode: "word", style: { fg: fgOf(t) }, children: t.content }),
      ],
    })
  );
  return jsx("box", { children: [header, ...rows] });
}

type DialogUi = { dialog: { select(options: { title: string; placeholder?: string; options: Array<{ title: string; description: string; footer: string; value: FeatureKey }> }): Promise<string | undefined> } };

export async function openFeatureDialog(ui: DialogUi, file: string) {
  for (;;) {
    const options = statusItems(readFlags(file)).map((i) => ({ title: i.key, description: i.description, footer: i.on ? "on" : "off", value: i.key }));
    const pick = await ui.dialog.select({ title: "omo-v2 features — enter toggles, esc closes", placeholder: "Search features", options });
    if (!pick) return;
    toggleFlag(file, pick as FeatureKey);
  }
}

export default Plugin.define({
  id: "s12ryt-oh-my-opencodev2",
  setup(ctx) {
    const dir = ctx.location?.directory;
    if (!dir) return;
    const file = join(dir, ".omo-v2", "flags.json");
    const todosDir = join(dir, ".omo-v2", "todos");
    const pal = paletteOf(ctx.theme as Theme | undefined);
    const [flags, setFlags] = createSignal<Flags | undefined>(readFlags(file));
    const [open, setOpen] = createSignal(true);
    const [todoOpen, setTodoOpen] = createSignal(true);
    let session = "";
    const [todos, setTodos] = createSignal<{ session: string; list: Todo[] }>({ session: "", list: [] });
    const refresh = () => {
      const next = readFlags(file);
      if (JSON.stringify(next) !== JSON.stringify(flags())) setFlags(next);
      const list = session ? (loadTodos(todosDir, session) ?? []) : [];
      const cur = todos();
      if (cur.session !== session || JSON.stringify(cur.list) !== JSON.stringify(list)) setTodos({ session, list });
    };
    const timer = setInterval(refresh, ctx.options?.pollMs ?? 1000);
    timer.unref?.();
    const items = () => statusItems(flags());
    const disposeSlot = ctx.ui.slot({
      append: "sidebar.content",
      render: (input) => {
        if (session !== input.sessionID) {
          session = input.sessionID;
          setTimeout(refresh, 0);
        }
        const cur = todos();
        const list = cur.session === input.sessionID ? cur.list : [];
        return jsx("box", {
          flexDirection: "column", gap: 1,
          children: [
            featureSection({
              items: items(),
              pal,
              open: open(),
              count: items().filter((i) => i.on).length,
              onToggleHeader: () => setOpen(!open()),
              onToggleItem: (key) => {
                toggleFlag(file, key);
                refresh();
              },
            }),
            ...(list.length ? [todoSection({ todos: list, pal, open: todoOpen(), onToggleHeader: () => setTodoOpen(!todoOpen()) })] : []),
          ],
        });
      },
    });
    ctx.keymap.layer(() => ({
      mode: "global",
      commands: [{
        id: "omo.features", title: "omo-v2: feature switches", description: "Toggle omo-v2 features in a dialog",
        group: "omo-v2", palette: true, slash: { name: "omo" },
        run: () => openFeatureDialog(ctx.ui as never, file),
      }, ...statusItems(undefined).map((i) => ({
        id: `omo.toggle.${i.key}`, title: `omo-v2: toggle ${i.key}`, description: i.description,
        group: "omo-v2", palette: true as const, slash: { name: `tk:${i.key}` },
        run: () => {
          const next = toggleFlag(file, i.key);
          setFlags(next);
          ctx.ui.toast.show({ message: `${i.key}: ${next[i.key] ? "on" : "off"}` });
        },
      }))],
    }));
    return () => {
      clearInterval(timer);
      disposeSlot();
    };
  },
});
