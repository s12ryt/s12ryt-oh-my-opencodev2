// 功能索引
// L12-L15  imports
// L16-L17  型別：Palette / Theme
// L19-L20  paletteOf：host theme 提供 surface("dialog") 時取其調色盤，否則直接用 theme
// L22-L38  footerRow：MCP 列風格的 footer（• 顏色依開關狀態：on 綠 / off 灰）
// L41-L54  DialogUi 型別 / openFeatureDialog：dialog.select 選一個功能即切換並重開，Esc 關閉
// L56-L93  tui 入口：Plugin.define → prompt.footer.status slot（每秒輪詢 flags.json 刷新）+ /omo 指令（keymap.layer 無 cleanup，隨 TUI 生命週期）

import { Plugin } from "@opencode/plugin/tui";
import { jsx } from "@opentui/solid/jsx-runtime";
import { createSignal } from "solid-js";
import { join } from "node:path";
import { type FeatureKey } from "./flags";
import { type Flags, readFlags, statusItems, toggleFlag, type StatusItem } from "./statusline";

type Palette = { text: { base: string; muted: string; feedback: { success: { base: string } } } };
type Theme = Partial<Palette> & { surface?: (name: string) => Partial<Palette> | undefined };

const paletteOf = (theme: Theme | undefined): Partial<Palette> =>
  (typeof theme?.surface === "function" ? theme.surface("dialog") : theme) ?? {};

function footerRow(items: StatusItem[], pal: Partial<Palette>, open: () => void) {
  const base = pal.text?.base;
  const muted = pal.text?.muted;
  const on = pal.text?.feedback?.success?.base;
  return jsx("box", {
    flexDirection: "row",
    gap: 1,
    flexShrink: 0,
    children: [
      jsx("text", { style: { fg: base }, onMouseUp: open, children: "omo-v2" }),
      ...items.flatMap((item) => [
        jsx("text", { flexShrink: 0, style: { fg: item.on ? on : muted }, children: "•" }),
        jsx("text", { style: { fg: base }, children: item.key }),
        jsx("text", { style: { fg: muted }, children: item.on ? "on" : "off" }),
      ]),
    ],
  });
}

type DialogUi = {
  dialog: {
    select(options: { title: string; placeholder?: string; options: Array<{ title: string; description: string; footer: string; value: FeatureKey }> }): Promise<string | undefined>;
  };
};

export async function openFeatureDialog(ui: DialogUi, file: string) {
  for (;;) {
    const options = statusItems(readFlags(file)).map((item) => ({ title: item.key, description: item.description, footer: item.on ? "on" : "off", value: item.key }));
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
    const pal = paletteOf(ctx.theme as Theme | undefined);
    const [flags, setFlags] = createSignal<Flags | undefined>(readFlags(file));
    const refresh = () => {
      const next = readFlags(file);
      if (JSON.stringify(next) !== JSON.stringify(flags())) setFlags(next);
    };
    const timer = setInterval(refresh, ctx.options?.pollMs ?? 1000);
    timer.unref?.();
    const disposeSlot = ctx.ui.slot({
      append: "prompt.footer.status",
      render: () => footerRow(statusItems(flags()), pal, () => void openFeatureDialog(ctx.ui, file)),
    });
    ctx.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "omo.features",
          title: "omo-v2: feature switches",
          description: "Toggle omo-v2 features (same as /tk)",
          group: "omo-v2",
          palette: true,
          slash: { name: "omo" },
          run: () => openFeatureDialog(ctx.ui, file),
        },
      ],
    }));
    return () => {
      clearInterval(timer);
      disposeSlot();
    };
  },
});
