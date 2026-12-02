# s12ryt-oh-my-opencodev2

[![CI](https://github.com/s12ryt/s12ryt-oh-my-opencodev2/actions/workflows/ci.yml/badge.svg)](https://github.com/s12ryt/s12ryt-oh-my-opencodev2/actions/workflows/ci.yml)

OpenCode 2（`@opencode/plugin` 2.x）本機插件，把 oh-my-openagent（omo）3.15.x 在 V1 的核心功能以精簡方式移植到 V2，並補上 opencode-skillful 的三個 skill 工具。每個功能都是獨立模組，附 bun test。

## 功能

| 組 | 功能 | 模組 |
|---|---|---|
| E | `/tk <feature> on\|off\|status` 即時開關，狀態存 `.omo-v2/flags.json` | `flags.ts`、`tk-command.ts` |
| E1 | 讀檔時注入專案 README / AGENTS.md / 規則檔（`.claude/rules`、`.cursor/rules`、`.github/instructions` 等），受 `inject` 開關 | `inject.ts` |
| A1 | 覆蓋 `read`（每行帶行號、圖片過大自動縮小）與 `edit`（hashline 前綴比對、not found / multiple matches 錯誤、寬鬆空白 / EOL 復原） | `tools/read.ts`、`tools/edit.ts`、`hooks/image.ts` |
| A2 | 工具輸出超過 2000 行或 50 KB 自動截斷，全文存 `.omo-v2/tool-output/` | `hooks/truncate.ts` |
| A3 | `bash` 用 `cat` 讀超過 512 KB 的檔案會被攔截，建議改用 `read` | `hooks/bash-guard.ts` |
| A5 | 覆蓋 `webfetch`：跨網域 3xx 重新導向直接拒絕 | `hooks/webfetch.ts` |
| A6 | `write` 已存在但本 session 未讀過的檔案會被拒絕 | `hooks/write-guard.ts` |
| A7 | 寫入 `.json` 自動修尾逗號 / 圍欄；程式碼檔案 `/* */` 未閉合提出警告 | `hooks/recovery.ts` |
| B | `/ralph-loop`、`/cancel-ralph`；session idle 且 todo 有未完成項目時自動以 synthetic 訊息續作（冷卻 5 秒、停滯 3 次或連續失敗 5 次停止），受 `todoNudge` 開關 | `todo-continuation.ts`、`ralph-command.ts` |
| C | session idle 1.5 秒後桌面通知（Windows toast / macOS osascript / Linux notify-send）；背景任務結束通知父 session | `notify.ts` |
| C + E | 狀態列：系統提示附加開關狀態、RPC `s12ryt-omo-v2.status`、TUI `prompt.footer.status`（每個功能一列「• 名稱 on/off」，綠點 = on、灰點 = off）與 `/omo` 開關對話框 | `status.ts`、`statusline.ts`、`tui.ts` |
| D | `skill_find` / `skill_use` / `skill_resource` 三工具，並移除內建 `skill` 工具 | `skill-tools.ts` |
| G | `milestone_artifact_search` 改名為 `artifact_search` | `rename-tools.ts` |
| F | 啟動後 5 秒檢查 npm 相依插件是否有新版，有則通知（不安裝） | `update-check.ts` |

## 安裝

### 方式一：npm（公開，建議）

套件發布在公開 npm，名稱 `@s12ryt/oh-my-opencodev2`（首次發布由 Release 觸發，見下方「發布到 npm」）：

```bash
opencode plugin add @s12ryt/oh-my-opencodev2
```

### 方式二：GitHub Packages（npm registry，需驗證）

套件發布在 GitHub Packages（`npm.pkg.github.com`），名稱 `@s12ryt/oh-my-opencodev2`。GitHub Packages 即使是公開套件也要求以個人存取權杖（PAT，需 `read:packages` 權限）驗證，請先在 `~/.npmrc` 加入：

```ini
@s12ryt:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=<你的 PAT>
```

再以 OpenCode 2 CLI 安裝：

```bash
opencode plugin add @s12ryt/oh-my-opencodev2
```

或直接在 `opencode.json` 的 `plugins` 加入 `{ "package": "@s12ryt/oh-my-opencodev2" }`。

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

需求：OpenCode 2 CLI（`npm i -g @opencode/cli`，CI 驗證版本 2.4.3）、bun、`@opencode/plugin ^2.0.4`、`@opencode/schema ^2.4.3`、`sharp`（圖片縮放）。TUI 狀態列入口 `src/tui.ts` 使用 host 載入 TUI 外掛時提供的 `@opentui/solid`（jsx-runtime），不隨套件安裝 `solid-js` / `@opentui`（僅列 devDependencies 供型別檢查）。不可改用 `solid-js/h/jsx-runtime`（Solid 的 DOM runtime）：TUI 行程沒有 `Element`，會讓 slot crash（0.1.2 修正）。

資料目錄 `<專案>/.omo-v2/`：`flags.json`（開關狀態）、`tool-output/`（截斷全文）、`images/`（縮圖快取）。

## 與 micode 的衝突

本插件假設**不同時安裝 micode**。兩者都載入時會互相覆蓋：

- 本插件會把 `milestone_artifact_search` 改名為 `artifact_search`；micode 本身已有 `artifact_search`，兩者會撞名。
- 本插件覆蓋內建 `read` / `edit` / `webfetch`，並移除內建 `skill` 工具；micode 也會挂自己的 `tool.execute.after` hook（截斷、註解檢查等），行為會疊加。
- micode 的 `tokenAwareTruncation` / `contextWindowMonitor` 與本插件的 A2 截斷功能重疊。

要做到兩者共存，請先在 `opencode.json` 用 `disabled_tools` 關掉其中一邊的同名工具。

## 指令

- `/tk <feature> on|off|status`：功能開關（`inject`、`todoNudge`）
- `/omo`（TUI）：功能開關對話框，↑↓ 選功能、Enter 切換、Esc 關閉；輸入框 footer 的「omo-v2」也可點擊開啟。尚未執行過 `/tk` 時 footer 以預設值（全 on）顯示。
- `/ralph-loop`：重新啟動本 session 的 todo 自動續作
- `/cancel-ralph`：停止本 session 的自動續作（session 結束後恢復預設）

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

功能行為參考 oh-my-openagent 3.15.2（`todo-continuation-enforcer`、`directoryReadmeInjector` / `directoryAgentsInjector` / `rulesInjector`、`session-notification`、`auto-update-checker`）與 opencode-skillful 1.2.5 原始碼；兩者皆為 V1 插件，本插件以 `@opencode/plugin` 2.x API 重寫，未包含其原始碼。
