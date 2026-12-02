// 功能索引
// L10-L21  tui 入口：Plugin.define，於 prompt.footer.status slot 顯示狀態列

import { Plugin } from "@opencode/plugin/tui";
import { jsx } from "@opentui/solid/jsx-runtime";
import { join } from "node:path";
import { readFlags, statusLine } from "./statusline";

export default Plugin.define({
  id: "s12ryt-oh-my-opencodev2",
  setup(ctx) {
    const dir = ctx.location?.directory;
    if (!dir) return;
    return ctx.ui.slot({
      append: "prompt.footer.status",
      render: () => jsx("text", { children: statusLine(readFlags(join(dir, ".omo-v2", "flags.json"))) }),
    });
  },
});
