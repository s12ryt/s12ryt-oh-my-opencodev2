# s12ryt-oh-my-opencodev2

[![CI](https://github.com/s12ryt/s12ryt-oh-my-opencodev2/actions/workflows/ci.yml/badge.svg)](https://github.com/s12ryt/s12ryt-oh-my-opencodev2/actions/workflows/ci.yml)

OpenCode 2（`@opencode/plugin` 2.x）本機插件，把 oh-my-openagent（omo）3.15.x 在 V1 的核心功能以精簡方式移植到 V2，並補上 opencode-skillful 的三個 skill 工具。每個功能都是獨立模組（`src/*.ts`），各自附 bun test。

- [安裝](#安裝)
- [功能一覽](#功能一覽)
- [各功能說明（怎麼用、在哪裡實現）](#各功能說明怎麼用在哪裡實現)
- [與 micode 的衝突](#與-micode-的衝突)
- [設定與資料目錄](#設定與資料目錄)
- [專案結構](#專案結構)
- [測試](#測試)
- [CI / 驗證](#ci--驗證)
- [發布](#發布)
- [發布到 npm](#發布到-npm)
- [來源](#來源)

## 安裝

需求：OpenCode 2 CLI（`npm i -g @opencode/cli`，CI 驗證版本 2.4.3）、bun（原始碼直接以 `.ts` 發布，由 bun 載入）。執行期相依：`@opencode/plugin`、`@opencode/schema`、`sharp`（圖片縮放）。TUI 入口 `src/tui.ts` 使用 host 載入 TUI 外掛時提供的 `@opentui/solid`（jsx-runtime）與 `solid-js`（host 別名，單一 runtime），套件本身不安裝它們（只在 devDependencies 供型別檢查）。

### 方式一：npm（公開，建議）

```bash
opencode plugin add @s12ryt/oh-my-opencodev2
```

### 方式二：GitHub Packages（需驗證）

GitHub Packages 即使是公開套件也要求以個人存取權杖（PAT，需 `read:packages`）驗證，請先在 `~/.npmrc` 加入：

```ini
@s12ryt:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=<你的 PAT>
```

再執行 `opencode plugin add @s12ryt/oh-my-opencodev2`，或在 `opencode.json` 的 `plugins` 加入 `{ "package": "@s12ryt/oh-my-opencodev2" }`。

### 方式三：本機目錄

```bash
git clone https://github.com/s12ryt/s12ryt-oh-my-opencodev2.git
cd s12ryt-oh-my-opencodev2 && bun install
```

在專案 `opencode.json` 以本機目錄載入：

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [{ "package": "/abs/path/to/s12ryt-oh-my-opencodev2" }]
}
```

安裝後以 `opencode plugin list` 確認出現 `s12ryt-oh-my-opencodev2`。更新：`opencode plugin update`（server 部分即時生效）；TUI 部分在 TUI 啟動時載入，更新後需重開 TUI。

**選擇性設定**：本插件的待辦工具名為 `TodoWrite`，與 host 內建的 `todowrite` 不同名，所以側欄順序預設就是「Context → Limit → MCP → omo-v2 → Todo」，不需額外設定。只有在你自行開啟 host 旗標 `experimental.todo`（讓 host 的 `todowrite` 回來）時，才需要在 `plugin` 陣列加入 `"-opencode.sidebar.todo"` 關閉 host 內建 Todo 區塊（開頭的 `-` 是 OpenCode 的「停用內建插件」語法，需重開 TUI 生效）。

## 功能一覽

| 組 | 功能 | 怎麼用 | 實現位置 |
|---|---|---|---|
| E | 功能開關 | `/tk:<feature>` 切換（輸入一次切換一次；TUI 端直接處理、**不送訊息給 agent**；輸入 `/tk` 只列出 `/tk:inject`、`/tk:todoNudge` 兩個候選）；TUI 側欄「omo-v2」區塊（排在內建 MCP 之後）點列切換；`/omo` 對話框 | `flags.ts`、`statusline.ts`、`tui.ts` |
| E1 | 讀檔注入 README / AGENTS / 規則 | 自動（`read` 後附加），受 `inject` 開關 | `inject.ts` |
| A1 | 覆蓋 `read` / `edit` | 自動（取代內建工具） | `tools/read.ts`、`tools/edit.ts`、`hooks/image.ts` |
| A2 | 工具輸出截斷 | 自動 | `hooks/truncate.ts` |
| A3 | `bash` 大檔 `cat` 防護 | 自動 | `hooks/bash-guard.ts` |
| A5 | 覆蓋 `webfetch`（擋跨網域重新導向） | 自動 | `hooks/webfetch.ts` |
| A6 | `write` 未讀既有檔保護 | 自動 | `hooks/write-guard.ts` |
| A7 | 寫入復原（JSON 修復、註解警告、寬鬆 edit） | 自動 | `hooks/recovery.ts` |
| B | todo 自動續作 | 自帶 `TodoWrite` 工具（即 todowrite；host 2.4.3 預設不提供；host 有提供時不重複註冊）；側欄「Todo」清單；`/ralph-loop`、`/cancel-ralph`；受 `todoNudge` 開關 | `todo-continuation.ts`、`ralph-command.ts`、`tools/todo.ts`、`tui.ts` |
| C | 桌面通知 | 自動 | `notify.ts` |
| C + E | 狀態列 | 自動（系統提示）、RPC `s12ryt-omo-v2.status`、TUI 側欄 | `status.ts`、`tui.ts` |
| D | skill 三工具 | 模型呼叫 `skill_find` / `skill_use` / `skill_resource` | `skill-tools.ts` |
| F | 相依套件更新檢查 | 自動（啟動後 5 秒） | `update-check.ts` |
| G | 工具改名 | 自動（`milestone_artifact_search` → `artifact_search`） | `rename-tools.ts` |

入口 `src/index.ts` 的 `setup(ctx)` 負責把以下所有模組接上 V2 API（`ctx.tool.hook` / `ctx.tool.transform` / `ctx.session.hook` / `ctx.command.transform` / `ctx.event.subscribe` / `ctx.rpc.register`），`cleanup` 時逐一釋放。

## 各功能說明（怎麼用、在哪裡實現）

### E. 功能開關：`/tk:<feature>`、側欄開關列、`/omo`

- **用途**：即時開關下列功能，狀態存在 `<專案>/.omo-v2/flags.json`。目前兩個開關：`inject`（E1 讀檔注入）、`todoNudge`（B todo 自動續作）。兩者預設都是 on。
- **怎麼用**：
  - /tk:inject、/tk:todoNudge：切換該功能，輸入一次切換一次（on → off → on）。切換由 TUI 端直接寫入 `flags.json`，**不會送訊息給 agent、不多佔一輪對話**，結果只以 toast 顯示（如 `inject: off`），側欄該列即時變色。
  - 沒有裸 `/tk` 指令：輸入 `/tk` 時，TUI 指令候選只會列出 `/tk:inject`、`/tk:todoNudge` 兩個。
  - TUI 側欄「omo-v2」區塊（排在內建 Context、Limit、MCP 區塊之後）：每個功能一列「• 名稱 on/off」，綠點 = on、灰點 = off；**點該列直接切換**，點標題折疊 / 展開；狀態每秒輪詢一次，所以 `/tk:<feature>` 改了也會跟著變。
    host 的側欄插槽（`sidebar.content`）只有「最前（prepend）/ 最後（append）/ 之前 / 之後」四種定位，同一位置的多個貢獻依插件啟用順序排列；內建的 Context、Limit、MCP 區塊是「最後」群組且先於外掛，所以外掛只能排在整個內容區的最前或最後，無法單獨插在內建 MCP 與內建 Todo 之間。本插件的做法：待辦工具取名 `TodoWrite`（與 host 的 `todowrite` 不同名），host 內建 Todo 區塊只認 `todowrite` 的呼叫紀錄、因此不會出現，側欄順序即為「MCP → omo-v2 → Todo（本插件的清單）」，不需任何設定。
  - `/omo`（或命令面板搜「omo-v2: feature switches」）：選單列出每個功能與說明，Enter 切換並重新整理，Esc 關閉。
  - 尚未執行過任何切換時 `flags.json` 不存在，全部以預設 on 顯示。
- **實現位置**：
  - `src/flags.ts`：`FEATURES`（開關清單與說明，新增開關只要加一列）、`createFlagStore(file)`（讀寫 `flags.json`，以檔案 mtime / size 快取避免重複讀檔）、`formatStatus`。
  - `src/tui.ts` 的 keymap 指令：每個功能一個 `slash: { name: "tk:<feature>" }` 指令（TUI 以指令名完全比對，`/` 後到第一個空白即指令名，所以冒號是名稱的一部分；因為沒有裸 `tk`，輸入 `/tk` 只會列出這兩個），`run` 直接呼叫 `toggleFlag` 再以 `ctx.ui.toast.show` 顯示新狀態。server 端**不**註冊 `/tk`：舊版（≤ 0.1.6）用 `ctx.session.prompt` 回覆新狀態，會讓 agent 多回一輪，v0.1.7 起移除。
  - `src/statusline.ts`：`readFlags(file)`（含 stat 快取）、`statusItems(flags)`、`statusLine(flags)`、`toggleFlag(file, key)`（TUI 端直接寫 `flags.json`；server 端的 store 靠 stat 快取看到變更）。
  - `src/tui.ts`（TUI 入口，`@opencode/plugin/tui` 的 `Plugin.define`）：`ctx.ui.slot({ append: "sidebar.content" })` 掛上 `featureSection`（比照 host 內建 MCP 區塊的排版與取色 `theme.surface("dialog")`），同一個 claim 內在其下方接著渲染 `todoSection`（B 的 Todo 清單）；`ctx.keymap.layer` 註冊 `/omo`（`ctx.ui.dialog.select`）與每個功能的 `/tk:<feature>` 切換指令（`toggleFlag` + toast）；`setInterval` 輪詢 `readFlags` / `loadTodos` 更新 signal。
### E1. 讀檔注入（README / AGENTS.md / 規則檔）

- **用途**：模型用 `read` 讀檔時，自動在輸出尾端附加該目錄往上找到的 `AGENTS.md`、`README.md`，以及符合條件的規則檔，讓模型不必另外讀專案說明。
- **怎麼用**：自動；`/tk:inject` 可關閉。
- **實現位置**：`src/inject.ts` 的 `attachInjectors(tool, store, { rootDir })`，以 `ctx.tool.hook("execute.after")` 攔 `read` 的結果。每個 session 每個目錄只注入一次（`session.deleted` 時清除）。附加格式：
  - `[Directory Context: <AGENTS.md 絕對路徑>]`
  - `[Project README: <README.md 絕對路徑>]`
  - `[Rule: <相對路徑>]` + `[Match: alwaysApply]` 或 `[Match: glob: <pattern>]` + 規則本文
  - 規則來源（依序）：`.omo/rules`、`.claude/rules`、`.cursor/rules`、`.github/instructions`、`.sisyphus/rules`，以及 `.github/copilot-instructions.md`；副檔名 `.md` / `.mdc`；frontmatter 支援 `alwaysApply: true`、`globs` / `paths` / `applyTo`（`!` 開頭為排除），無 pattern 的規則不套用。

### A1. 覆蓋 `read` 與 `edit`

- **用途**：`read` 每行帶行號前綴（`N: `），圖片過大自動縮小；`edit` 接受帶行號前綴的 `oldString`，找不到時嘗試寬鬆比對。
- **怎麼用**：自動（`ctx.tool.transform` 以本插件的 `read` / `edit` 取代內建同名工具）。`edit` 參數：`filePath`、`oldString`、`newString`、`replaceAll`。
- **實現位置**：
  - `src/tools/read.ts` `makeReadTool`：文字 → `numberLines`；圖片（png / jpeg / webp / gif / tiff）先 `stat` 大小，超過 1 MB 才讀入並以 sharp 縮到長邊 1568，縮圖存 `<專案>/.omo-v2/images/<sha1>.png|.jpg`，以 `content: [{ type: "file" }]` 回傳。 文字結果以 `content`（字串）回傳，不含 `output` / `title`：V2 規則是未宣告 output schema 的工具結果不得帶 `output`，否則 host 會記成呼叫失敗（工具列顯示 ✗）；本插件的 read / edit / webfetch / skill 工具與 `TodoWrite` 都遵守。
  - `src/hooks/image.ts`：`shouldResize`、`resizeImage`（sharp 以 dynamic import 延遲載入）、`imageMime`。
  - `src/tools/edit.ts`：`stripHashline`（去掉 `N: ` 前綴）、`applyEdit`（單次掃描計數；錯誤訊息 `oldString not found in file`、`multiple matches (N) of oldString; add more context or set replaceAll`）；not found 時呼叫 `relaxedEdit`（忽略行尾空白與 CRLF / LF 差異，保留縮排），成功會在輸出標示 `relaxed match`。

### A2. 工具輸出截斷

- **用途**：任何工具輸出超過 2000 行或 50 KB 時截斷，避免吃光上下文。
- **怎麼用**：自動。截斷後輸出尾端會附一行提示，告知全文存在哪裡：`<專案>/.omo-v2/tool-output/tool-output-<時間戳>-<序號>.txt`。
- **實現位置**：`src/hooks/truncate.ts` 的 `attachTruncator(tool, { maxLines, maxBytes }, dir)`，以 `ctx.tool.hook("execute.after")` 處理 `result.content`（經 `src/hooks/result-text.ts` 的 `resultText` / `setResultText`，同時支援字串與 host 正規化後的 `[{ type: "text", text }]`）；`truncateOutput` 只掃描前 maxLines 行。

### A3. `bash` 大檔 `cat` 防護

- **用途**：模型用 `cat` 讀超過 512 KB 的檔案時攔截，建議改用 `read`（才有截斷保護）。
- **怎麼用**：自動。
- **實現位置**：`src/hooks/bash-guard.ts` 的 `attachBashGuard(tool, maxBytes)`，以 `ctx.tool.hook("execute.before")` 攔 `bash`；`catTargets` 解析指令中的 `cat` 目標（指令不含 `cat` 時直接放行），`createBashGuard` 另防超大 heredoc。

### A5. 覆蓋 `webfetch`

- **用途**：阻擋跨網域的 3xx 重新導向（例如 A 網址導向 B 網域），避免被導到非預期來源。
- **怎麼用**：自動；參數 `url`、`format`。同網域的重新導向會自動跟隨（最多 5 跳）。
- **實現位置**：`src/hooks/webfetch.ts` 的 `makeWebfetchTool(fetchImpl?, maxHops?)`，以 `redirect: "manual"` 逐一檢查 `Location`；`isCrossOriginRedirect` 比較 protocol 與 host。

### A6. `write` 未讀既有檔保護

- **用途**：模型要 `write` 覆蓋一個已存在、但本 session 沒讀過的檔案時拒絕，強制先 `read`，避免盲改。
- **怎麼用**：自動。被拒時錯誤訊息為 `write refused: "<路徑>" already exists but was not read in this session; read it first`；讀過（或該檔是本 session 寫出的）之後即可寫入。已讀記錄以 session 為單位，session 刪除後清除。
- **實現位置**：`src/hooks/write-guard.ts` 的 `attachWriteGuard(tool)`：`execute.before`（`read` → 記錄；`write` → 檢查）、`execute.after`（`write` 成功 → 視為已讀）；`createWriteGuard` 為 `Map<sessionID, Set<路徑>>`。

### A7. 寫入復原

- **用途**：減少模型寫出壞檔：`.json` 有尾逗號或被 markdown 圍欄包住時自動修復並覆寫；程式碼檔的 `/* */` 未閉合時提出警告；`edit` 找不到 oldString 時寬鬆比對。
- **怎麼用**：自動。修復後會在工具輸出附加 `[repaired invalid JSON: removed trailing commas / code fence]` 或 `[warning: unbalanced block comment in file]`。
- **實現位置**：`src/hooks/recovery.ts` 的 `attachRecovery(tool)`（`ctx.tool.hook("execute.after")`，只處理 `.json` 與 `.ts/.tsx/.js/.jsx/.css/.c/.cpp`）；純函式 `repairJson`、`unbalancedComment`、`relaxedEdit`（供 `tools/edit.ts` 使用）。

### B. todo 自動續作（自帶 `TodoWrite`、`/ralph-loop`、`/cancel-ralph`）

- **用途**：session 閒置（模型停下來）但 todo 清單還有未完成項目時，自動送一段系統指示要模型繼續做，直到全部完成。omo 原版的 ralph loop 已棄用，這裡移植的是它現行的 `todo-continuation-enforcer`。
- **自帶 `TodoWrite`**：OpenCode 2.4.3 把內建 `todowrite` 工具放在實驗旗標 `todo` 之後、預設不註冊，模型沒有待辦清單可用。本插件在 host 沒有提供時自帶這個工具，參數相同（`{ todos: [{ content, status }] }`），名稱取 `TodoWrite`（大小寫不同即不同名）：host 內建的 Todo 側欄只認 `todowrite` 的呼叫紀錄，所以不會被插件喚醒、也不需手動關閉，清單改由本插件顯示在 omo-v2 區塊下方。想在提示詞裡指定時請寫 `TodoWrite`（模型多半也能把 `todowrite` 對應過來）。若自行在 `opencode.json` 設 `"experimental": { "todo": true }`，host 的 `todowrite` 會回來（插件檢查到 host 已提供就不重複註冊），此時 host 內建 Todo 區塊才會再出現，可用 `"-opencode.sidebar.todo"` 關閉。
- **側欄 Todo 清單**：`src/tui.ts` 的 `todoSection` 讀取 `<專案>/.omo-v2/todos/<sessionID>.json`，每秒輪詢；外觀比照 host 內建 Todo 區塊：標題「Todo」、超過 2 條才可折疊（▼ / ▶）、折疊時顯示「 (N remaining)」、`[ ]` pending、`[•]` in_progress（警告色）、`[✓]` completed、`[-]` cancelled（faint 色）；沒有 todo 時不顯示。
- **怎麼用**：預設啟用（可用 `/tk:todoNudge` 關閉）。模型呼叫 `TodoWrite` 即建立 / 更新本 session 的清單（每次送出完整清單；`status` 為 `pending` / `in_progress` / `completed` / `cancelled`），側欄「Todo」清單會顯示（本插件的清單，接在 omo-v2 區塊下方）。`/cancel-ralph` 停止本 session 的自動續作；`/ralph-loop` 重新啟動。停止狀態以 session 為單位，session 結束即恢復。
- **實現位置**：`src/todo-continuation.ts`
  - `attachTodoContinuation(session, tool, state, nudge, options)`：`ctx.session.hook("experimental.idle")`（先經 `options.todos` 讀取插件自身儲存的清單；背景工作仍在執行時不續作）＋ `ctx.tool.hook("execute.after")` 追蹤 `todowrite` / `TodoWrite` 的清單（host 或插件提供的版本皆適用；V2 沒有 todo API）。
  - `src/tools/todo.ts` `makeTodoTool(dir)`：插件自帶的 `TodoWrite`，`execute` 把清單寫入 `<專案>/.omo-v2/todos/<sessionID>.json`，結果文字放在 `content`（比照 host：`Todos updated: 1/3 completed, …`／`Todos cleared`）並帶 `metadata.todos`；`src/index.ts` 在 `tool.transform` 內以 `ed.list()` 檢查，host 已提供 `todowrite` 或 `TodoWrite` 時不重複註冊。
  - `decide(state, now, backgroundCount)` 決定是否續作：已停止 / 全部完成 / 無 todo → 跳過；冷卻 5 秒（失敗每次加倍，最多 2⁵）；同一清單連續 3 次未變化（停滯）或連續失敗 5 次 → 停止（5 分鐘後重置）。
  - 續作訊息 `buildContinuationPrompt`：`[SYSTEM DIRECTIVE: S12RYT-OH-MY-OPENCODEV2 - TODO CONTINUATION]` + 進度 `[Status: done/total completed, N remaining]` + `Remaining tasks:` 清單，以 `ctx.session.synthetic` 送入同一 session。
  - 多個插件實例（多個 location runtime）共用 `.omo-v2/continuation/` 的 claim 檔（`src/claim.ts`），同一次閒置只續作一次。
  - `src/ralph-command.ts`：`makeRalphCommands(state, reply)` 產生兩個指令。

### C. 桌面通知

- **用途**：模型停下來等你、問你問題、需要權限，或背景任務結束時，跳出系統桌面通知。
- **怎麼用**：自動。
  - session 閒置 1.5 秒後：「OpenCode · <session 標題>」+ `Agent is ready for input` + 最後一則使用者 / 助理訊息摘要；這 1.5 秒內有任何活動就取消；todo 仍有未完成項目時不通知（因為 B 會自動續作）。
  - 模型呼叫 `question` / `ask_user_question` / `askuserquestion`：立即彈出 `OpenCode` · `Agent is asking a question`（問題含 permission / approve / allow 等字眼則改送 `Agent needs permission to continue`）。偵測方式同 omo 原版：插件自己的 `tool.execute.before` hook，所以 TUI 有沒有焦點都會發（host 內建的通知只在 TUI 失焦時才發系統通知，焦點在別的 session / 分頁時不會有任何提示）；子 session 不通知。權限詢問：收到 `permission.asked`，或 `session.permissions` 有 `ask` 項目時送 `Agent needs permission to continue`（同 session 5 秒內只送一次）。
  - 子 session（背景）的 shell / 執行結束：桌面通知，並在父 session 收到 `[background] <kind> <status> in session <id>`（`resume: false`，不喚醒父 session）。
  - 平台：Windows（PowerShell WinRT toast）、macOS（`osascript`）、Linux（`notify-send`）；同一 session 同一訊息 5 秒內只送一次（`.omo-v2/notify/` claim）。
- **實現位置**：`src/notify.ts`：`attachNotifications(event, session, { tool, … })`（async）以 `ctx.event.subscribe({ signal })` 訂閱 `session.idle` / `session.created` / `permission.asked` / `session.permissions` / `session.tool.called`（只當活動標記；host 2.4.3 的事件 payload 沒有工具名稱）/ `session.shell.ended` / `session.execution.*` 等，並以 `ctx.tool.hook("execute.before")` 掛上 `createQuestionNotifier`（question 工具一被呼叫就立即通知）；`createIdleNotificationScheduler`（延遲與取消）、`createNotificationHandler`（分派）、`sendDesktopNotification`（各平台指令）、`buildWindowsToastScript`。事件 payload 在 `data` 欄位（`eventData`，相容舊的 `properties`）。

### D. skill 三工具

- **用途**：讓模型依名稱 / 描述搜尋 skill、載入 SKILL.md、讀 skill 的資源檔。
- **怎麼用**：模型呼叫工具（取代內建 `skill` 工具）：
  - `skill_find { query }`：名稱或描述的子字串搜尋（不分大小寫），回命中清單與統計。
  - `skill_use { skill_names: string[] }`：把每個 SKILL.md 全文以 synthetic 訊息載入對話，回 `{ loaded, not_found }`。
  - `skill_resource { skill_name, relative_path }`：讀 skill 目錄下 `scripts/`、`assets/`、`references/` 的檔案並注入對話；路徑不得離開 skill 目錄。
  - 掃描目錄：`<專案>/.opencode/skills`、`~/.claude/skills`、`~/.agents/skills`、`~/.config/opencode/skills`（各目錄下的 `<skill>/SKILL.md`）。
- **實現位置**：`src/skill-tools.ts`：`scanSkills`、`parseFrontmatter`、`findSkills`、`makeSkillTools(skills, send)`；`removeBuiltinSkill(event)` 在 `ctx.session.hook("context")` 內刪除 `event.tools.skill`。

### 狀態列（系統提示 / RPC / TUI）

- **用途**：讓模型與 TUI 都看得到目前開關狀態。
- **怎麼用**：自動。每次請求的系統提示會多一段 `[s12ryt-omo-v2 status]` + 各開關狀態；RPC 方法 `s12ryt-omo-v2` 的 `status` 回 `{ text }`；TUI 側欄區塊見「E. 功能開關」。
- **實現位置**：`src/status.ts`：`attachStatus(session, store)`（`ctx.session.hook("context")` 推入 `{ type: "text", text }`）、`rpcDefinition()` / `rpcHandlers(store)`（由 `src/index.ts` 以 `ctx.rpc.register` 註冊）；TUI：`src/tui.ts`。

### F. 相依套件更新檢查

- **用途**：啟動後檢查 npm 上的相依插件是否有新版。
- **怎麼用**：自動。第一個（非子）session 建立後 5 秒，以 `ctx.plugin.list()` 取來源為 npm 套件的插件，查 npm dist-tags；有新版時在該 session 送一則 `[update available] - <name>: <current> -> <latest>` 訊息（`resume: false`）。只檢查、不安裝；不檢查 OpenCode 本體與 MCP。
- **實現位置**：`src/update-check.ts`：`attachUpdateCheck({ event, pluginList, notify })`、`collectPluginPackages`、`checkUpdates`（平行查詢）、`isNewerVersion`、`formatUpdateNotice`。

### G. 工具改名

- **用途**：把 micode 的 `milestone_artifact_search` 改名為 `artifact_search`（僅在該工具存在時生效）。
- **實現位置**：`src/rename-tools.ts` `renameTool(event, from, to)`，在 `ctx.session.hook("context")` 內與 D 的 `removeBuiltinSkill` 一起執行。

## 與 micode 的衝突

本插件假設**不同時安裝 micode**。兩者都載入時會互相覆蓋：

- 本插件會把 `milestone_artifact_search` 改名為 `artifact_search`；micode 本身已有 `artifact_search`，兩者會撞名。
- 本插件覆蓋內建 `read` / `edit` / `webfetch`，並移除內建 `skill` 工具；micode 也會掛自己的 `tool.execute.after` hook（截斷、註解檢查等），行為會疊加。
- micode 的 `tokenAwareTruncation` / `contextWindowMonitor` 與本插件的 A2 截斷功能重疊。

要做到兩者共存，請先在 `opencode.json` 用 `disabled_tools` 關掉其中一邊的同名工具。

## 設定與資料目錄

所有狀態都在 `<專案>/.omo-v2/`，刪掉即重置：

| 路徑 | 內容 | 使用者 | 寫入者 |
|---|---|---|---|
| `flags.json` | 功能開關（`inject`、`todoNudge`） | E（`/tk:<feature>`、TUI、系統提示狀態列） | `/tk:<feature>`、`/omo`、側欄點擊 |
| `tool-output/` | 被截斷的工具輸出全文 | A2 | A2 |
| `images/` | 縮圖快取 | A1 | A1 |
| `notify/` | 通知去重 claim（5 秒） | C | C |
| `continuation/` | 自動續作去重 claim（冷卻期內） | B | B |
| `todos/` | 每 session 的 todo 清單（`<sessionID>.json`） | B（續作判斷、通知前的未完成檢查） | B（插件自帶的 `TodoWrite`；`session.deleted` 時刪除） |

## 專案結構

```
src/
  index.ts            入口：Plugin.define，setup 接上所有模組，cleanup 釋放
  tui.ts              TUI 入口（@opencode/plugin/tui）：側欄開關列 + Todo 清單 + /omo 對話框 + /tk:<feature> 切換（toast，不送訊息）
  flags.ts            開關定義與 flags.json 存取
  statusline.ts       TUI 用：readFlags / statusItems / statusLine / toggleFlag
  status.ts           系統提示狀態列 + RPC status
  todo-continuation.ts  B：todo 自動續作
  ralph-command.ts    B：/ralph-loop、/cancel-ralph
  notify.ts           C：桌面通知
  inject.ts           E1：讀檔注入
  skill-tools.ts      D：skill 三工具
  update-check.ts     F：更新檢查
  rename-tools.ts     G：工具改名
  session-cleanup.ts  session.deleted 統一清理各模組的 per-session 狀態
  claim.ts            檔案 claim（多實例去重）
  tools/read.ts       A1：覆蓋 read
  tools/edit.ts       A1：覆蓋 edit
  tools/todo.ts       B：自帶 TodoWrite（即 todowrite；清單存 .omo-v2/todos/）
  hooks/image.ts      A1：圖片縮放（sharp）
  hooks/truncate.ts   A2：輸出截斷
  hooks/result-text.ts A1 / A2 / A7 / E1：工具結果文字讀寫（result.content 字串 / text part 陣列）
  hooks/bash-guard.ts A3：cat 防護
  hooks/webfetch.ts   A5：覆蓋 webfetch
  hooks/write-guard.ts A6：write 保護
  hooks/recovery.ts   A7：寫入復原
tests/                CI 工作流與執行期相依的後設測試
```

每個 `src/*.ts` 都有對應的 `*.test.ts`（bun:test）；檔頭 1–35 行標註各功能的行號。

## 測試

```bash
bun test          # 單元測試（bun:test）
bunx tsc --noEmit # 型別檢查
```

## CI / 驗證

`.github/workflows/ci.yml` 於 push / pull_request / Release 執行（ubuntu-latest）：

1. `bun install --frozen-lockfile` → `bun test` → `bunx tsc --noEmit` → 匯入 smoke（`src/index.ts` 與 `src/tui.ts` 可載入且 id 正確）
2. 安裝 `@opencode/cli@2.4.3`（OpenCode 2 CLI）→ `opencode --version` 含 2.4.3
3. 以 `OPENCODE_CONFIG` 指向含本插件路徑的 `opencode.json`，`opencode debug config` 確認設定已載入、`opencode models --standalone` 確認 CLI 能帶著插件設定啟動
4. 真實 session smoke：設定 repo secrets `SMOKE_MODEL`（如 `openrouter/<model>`）、`SMOKE_PROVIDER`、`SMOKE_API_KEY` 後，`opencode run --standalone` 實際跑一輪並驗證 log 含插件 id；未設定 secrets 時此步驟 skipped

## 發布

1. 更新 `package.json` 的 `version`，commit 並 push 到 `main`
2. 在 GitHub 建立 Release，tag 必須為 `v<version>`（例如 `v0.1.0`）
3. Release 發布後，`ci.yml` 的 `publish` job 會在 `verify`（bun test / tsc / OpenCode V2 校驗）通過後自動 `npm publish` 到 GitHub Packages（使用內建 `GITHUB_TOKEN`，不需額外 secret；tag 與版本不一致會直接失敗）
4. 套件頁面：https://github.com/users/s12ryt/packages

註：GitHub Packages 的 npm registry 不支援 npm provenance attestation，因此發布不附加 `--provenance`。

## 發布到 npm

公開 npm（registry.npmjs.org）的發布由 `.github/workflows/npm-publish.yml` 負責，同樣在 Release `published` 時觸發，也可從 Actions 手動執行（`workflow_dispatch`）。

發布前只需設定一個倉庫秘密：

| Secret 名稱 | 用途 | 建立方式 |
|---|---|---|
| `NPM_TOKEN` | npm 登入用 token | npmjs.com → 頭像 → **Access Tokens** → Generate new token（Granular Access Token 勾選 `@s12ryt/oh-my-opencodev2` 的 Read and write，或 Classic Automation token） |

填寫位置：GitHub repo → **Settings → Secrets and variables → Actions → New repository secret**，Name 填 `NPM_TOKEN`，Value 貼上 token。

流程：更新 `version` → push → 建立 Release `v<version>` → `npm-publish.yml` 依序執行 tag 版本檢查、`bun test`、`tsc --noEmit`、`npm publish --access public`，最後以 `npm view` 驗證版本已上架。

其他可選秘密（給 `ci.yml` 的真實 session smoke，未填則略過）：`SMOKE_MODEL`、`SMOKE_PROVIDER`、`SMOKE_API_KEY`。

## 來源

功能行為參考 oh-my-openagent 5.1.30（`todo-continuation-enforcer`、`directoryReadmeInjector` / `directoryAgentsInjector` / `rulesInjector`、`session-notification`、`auto-update-checker`）與 opencode-skillful 1.2.5 原始碼；兩者皆為 V1 插件，本插件以 `@opencode/plugin` 2.x API 重寫，未包含其原始碼。
