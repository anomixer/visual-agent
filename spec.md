# Visual Agent — 實作需求規格書 (2026.10.28 Updated)

> 本地優先、無命令列、具備感知能力的 Windows 系統管家

> **讀法**：§1–§4 是**現行架構契約**（UI、核心模組、API、腳本格式）。
> §6 起是按日期累積的**歷史規格 / changelog**，記錄各版本要求與修正；其中少數已被後續版本取代（如 §8.8 能力門檻、§15.2.1 interim plan，已於文中標註「已移除 / 現行行為」）。
> **現行行為以程式碼為準**；若本檔與 `src/` 不一致，以程式碼為準並回修本檔。

---

## 1. 專案願景

打造一個「**本地優先、無命令列、具備感知能力**」的系統管家。目標是取代傳統複雜的裝機流程，實現「一句話（對話）或一鍵」完成所有系統優化、軟體安裝、硬體監控與資料保護。

---

## 2. 目前實作狀態 ✅

### 2.1 UI 架構（Multi-tab + VS Code）

```
┌─────────────────────────────────────────────────────────────┐
│ TitleBar  [檔案][檢視][說明]  ──  [●AI就緒]  ── [☀️↓↑] │
├────────────┬──────────────────────────┬─────────────────────┤
│ [搜尋...]   │ [🎨 Chalkboard] [📋 工作] │                     │
│  💡 推薦清單 │ ─────────────────────── │   💬 AI 對話        │
│  (sidebar) │     (Tab Content)        │   [🗑️ 清除]          │
│  ←→ drag  ─┤──────────────────────────│  ←→ drag            │
│            │  📖 工作日誌   ↕ drag     │  [使用者輸入框]      │
├────────────┴──────────────────────────┴─────────────────────┤
│ StatusBar  [🟢 AI就緒] │ [N個任務]              [v2026.8.7] │
└─────────────────────────────────────────────────────────────┘
```

- **分頁系統**：中間區域採用 Chrome 風格分頁，Chalkboard 為常駐分頁。
- **完全去 Terminal 化**：嚴禁顯示黑底白字 CMD/PowerShell 視窗
- **所有面板邊界可拖拉**調整大小，佈局持久化到 `localStorage`
- **本機對話持久化有預算**：`local_chat_sessions_v1` 上限 2 MiB。先保存全部文字，再依工作階段與訊息的新到舊回填附件 base64；超出預算的舊附件只留在記憶體，不寫入 storage。配額已滿導致寫入失敗時不得中斷對話流程。
- 深色主題為主，支援切換淺色模式
- **國際化支援**：完整中英雙語 UI，AI Engine Settings dialog 與 AI chat 根據語系自動切換

### 2.2 核心功能模組

| 模組 | 狀態 | 說明 |
|------|------|------|
| **SOP 執行引擎** | ✅ | 解析 `.md` SOP 腳本，執行 Check/Install/Verify 三階段 |
| **推薦清單** | ✅ | 動態偵測已有 SOP → 顯示 ⚡ 可自動執行，支援項目搜尋與安裝態沉底排序 |
| **SOP 清單** | ✅ | 左側 sidebar tab，列出全部 SOP，支援搜尋、加入任務、立即執行 |
| **工作清單** | ✅ | 任務 CRUD，進度條，狀態標籤，具備 Tab 分頁與 Badge 提醒 |
| **AI 對話** | ✅ | 本地 LLM，支援 Markdown 渲染、語音朗讀 (TTS) 與清除紀錄 |
| **AI 整合** | ✅ | 支援多種 Provider，自動參數配對，支援 Ollama Native API |
| **遠端 AI 回覆佇列** | ✅ | 逐 session 串行、跨 session 並行、190 秒逾時、LLM／硬體探測 abort、斷線取消與晚回抑制 |
| **多輪對話** | ✅ | 支援記憶 6 則對話，自動注入 SOP 目錄、任務進度與硬體簡報情境 |
| **效能優化** | ✅ | 背景任務並行化與模型狀態快取，減少非必要的聊天前置等待 |
| **硬體健康監控** | ✅ | 圓圈式監控，支援 CPU/GPU/RAM/Disk 偵測、顯卡溫度、重疊探測共用與可取消內建探測 |
| **監控插件系統** | ✅ | 支援 `plugins/*.js` 動態擴充監控項目，自動同步至 AppData |
| **AI Provider 設定** | ✅ | 支援 20+ 種雲端與地端 Provider，自動帶入 Base URL，儲存於 AppData |
| **互動安全機制** | ✅ | 系統變更 ACTION 由後端保管並回傳一次性 approval，綁完整動作與 session；支援對話中斷 |
| **本地 API 防護** | ✅ | Loopback 綁定、Host / Origin / Fetch-Site 檢查、per-process token 與 CORS 白名單 |
| **Agent Loop 預算** | ✅ | 每個 chat 請求共用 8 turns、12 次工具、180 秒 deadline；涵蓋首輪 ACTION 與自動抽取，重複 ACTION suppression |
| **自動初始設定** | ✅ | 新手友善！全新電腦啟動後，全自動於背景安裝 Ollama 與下載地端模型（gemma4:e2b-it-qat） |
| **啟動啟始畫面** | ✅ | 首次執行顯示「環境設定中」，再次執行顯示「伺服器啟動中」，自動淡出 |
| **UTF-8 編碼** | ✅ | PowerShell 輸出正確顯示中文，使用 `chcp 65001` 和 UTF-8 編碼 |
| **執行日誌** | ✅ | Mono 字體，依等級顯示色（info/warn/error/success），支援進度條原地更新 |
| **語音輸入** | ✅ | Web Speech API，中文語音轉文字 |
| **主題切換** | ✅ | Dark / Light，localStorage 記憶 |
| **風險預警提示** | ✅ | 歡迎畫面加入安全風險提示，提醒查證指令 |
| **EXE 一鍵打包** | ✅ | `.bat` 腳本全自動下載 Node/Rust/TauriCLI 依賴，將 Node Server 封裝成 Tauri Sidecar |
| **Exp經驗庫** | ✅ | 自動累積任務經驗，支援搜尋、SOP 篩選、Hover 展開、匯出 Markdown，卡片按時間倒序 |
| **Chalkboard** | ✅ | 互動式 Chalkboard 畫布，支援粉筆、板擦、圖形、圖片、文字框、PNG 匯出、多模態 AI 理解 |
| **雙向 SOP** | ✅ | 安裝類 SOP 支援 install/uninstall 雙向動作，UI 自動切換 |
| **多來源軟體推薦** | ✅ | 支援 winget、Microsoft Store、GitHub Releases 三大來源，AI 可自動產生 SOP |

### 2.3 SOPs 庫

| SOP ID | 功能 | 狀態 |
|----------|------|------|
| `rec_install_ollama` | 安裝 Ollama 本地 AI 引擎 | ✅ |
| `rec_pull_llm_model` | 下載 gemma4:e2b-it-qat 模型 | ✅ |
| `rec_install_chrome` | 靜默安裝 Google Chrome | ✅ |
| `rec_remove_copilot` | 移除 Windows Copilot | ✅ |
| `rec_backup` | 建立系統還原點 | ✅ |
| `sys_lang_ja_jp` | 安裝日文語系 | ✅ |
| `rec_office` | 安裝 LibreOffice 辦公套件 | ✅ |
| `rec_steam` | 安裝 Steam 遊戲平台 | ✅ |
| `rec_driver_check` | 檢查與下載 Windows Update 與驅動 | ✅ |
| `install-winhance` | 安裝 WinHance 優化工具 | ✅ |
| `backup-user-files` | 備份使用者檔案 | ✅ |
| `restore-user-files` | 還原使用者檔案 | ✅ |

> **註**：上表 ID 沿用早期命名（`rec_`/`sys_` 前綴）。現行正式清單以 `sops/<slug>/SOP.md` 的 16 個目錄為準（`install-ollama`、`pull-llm-model`、`install-chrome`、`remove-copilot`、`backup-system`、`install-language-{en-us,zh-tw,zh-cn,ja}`、`install-office`、`install-steam`、`check-drivers`、`install-winhance`、`install-playwright-chromium`、`backup-user-files`、`restore-user-files`）。

### 2.4 技術架構

```
browser ──── public/index.html
             public/style.css   (VS Code 設計系統)
             public/app.js      (前端邏輯 + resize)
                 │
                 │ HTTP (localhost:3210)
                 ▼
             src/server.js      (Express API / workflow orchestration)
             src/local-api-security.js (本機 API token / origin 邊界)
             src/safe-fetch.js  (公開網址抓取、SSRF 防護)
             src/oauth-token-cache.js  (依完整 OAuth 設定分鍵)
             src/agent/consent.js      (一次性精確動作 approval)
             src/agent/loop-budget.js  (turn / tool / deadline 預算)
             src/agent/sop-templates.js (winget / Store / GitHub SOP 模板)
             src/native-dialogs.js      (Windows 另存新檔對話框)
             src/remote-ai-queue.js    (遠端回覆串行、逾時與取消)
             src/llm.js         (Ollama / Provider / streaming)
             src/llm/protocol.js (訊息正規化、回應抽取、URL 與錯誤)
             src/sop-parser.js
             src/sop-executor.js
             src/system.js    (插件載入器)
                 │
                 │ Dynamic Load
                 ▼
             plugins/*.js     (硬體監控插件)
                 │
                 │ PowerShell / API
                 ▼
             sops/<slug>/SOP.md        (SOP 腳本庫)
             %APPDATA%\visual-agent\  (tasks.json, running-task.jsonl, sops/<slug>/SOP.md, plugins/)
```
- **監控插件系統**：`src/system.js` 負責動態載入 `plugins/*.js` 中的監控腳本。這些腳本會自動同步到 `%APPDATA%\visual-agent\plugins\` 目錄，並透過 PowerShell 或其他 API 介面獲取系統硬體資訊，實現可擴充的監控功能。外掛可接收選用的第二參 `{ signal }`；內建外掛會把它傳給子程序並在 await 前後檢查，忽略 signal 的自訂外掛無法被強制中止。
- **漸進拆分原則**：純函式、安全邊界與可獨立測試的預算邏輯優先抽模組；`server.js` 的 Agent 執行主迴圈與 `app.js` 的互動流程需先補行為測試，再採 strangler 式拆分，不全面重寫。

### 2.5 安全與正確性邊界（invariants）

> 本 app 能執行 SOP / PowerShell、持有 API Key，故以下為不可退讓的現行底線（2026.08.23 建立，2026.10.28 補強）：

- **HTTP API 僅綁本機且需鑑權**：`src/server.js` 以 `app.listen(PORT, '127.0.0.1')` 啟動，嚴禁改綁 `0.0.0.0`。每個 process 產生隨機 local API token；`/api/meta` 供前端取得 token，其餘 `/api/*` 必須帶 `X-Visual-Agent-Token`。Host、Origin、`Sec-Fetch-Site` 與 CORS 均採白名單，不得退回 `Access-Control-Allow-Origin: *`。遠端雙機協作走獨立 raw TCP（`remote-agent.js`，19168）。
- **Consent 由後端強制**：系統變更類 ACTION 必須先從執行佇列移除並存入 `AgentConsentStore`，前端只能取得不含完整指令的 `pendingActions` 摘要；`description` 必須顯示完整 ACTION 與提案當下解析出的 SOP 操作（install / uninstall）。確認時只送 `approvedActionId`、session 與 history，後端必須忽略可竄改的 `message`；approval 綁完整 ACTION、SOP 操作與 local chat session、5 分鐘過期且只能使用一次。無效、跨 session、過期或重放必須回 403。批准後直接執行 store 內保存的 ACTION，不得再當成 LLM 回覆解析。Agent Loop 的每一輪都必須套用同一 consent 攔截。
- **AI / 遠端 / Exp 內容必須淨化**：Markdown 與動態 HTML 必須經共同安全出口；DOMPurify 缺件或失敗時必須 fail-closed 為 escaped text，不得直接 `innerHTML` 未淨化內容。危險 URI、script 與 event handler 必須移除。
- **圖片 data URL 不可只信 MIME**：只接受 PNG / JPEG base64，檢查 magic bytes 並限制 16 MiB；SVG、偽裝內容與一般外部 URL 不得作為受信任的本機圖片附件。
- **Server-side fetch 防 SSRF 且取消須涵蓋 DNS**：外部文字抓取須使用 `safe-fetch.js`，只允許公開 HTTP(S) 位址，拒絕 URL credentials 與 private / loopback / link-local / non-routable IP；DNS 結果須固定到實際連線，redirect 逐次重驗，並限制時間、次數與回應大小。IPv6 必須先經 URL parser canonicalize，canonical `::ffff:<hextet>:<hextet>` 必須解碼回 dotted IPv4 後套用相同拒絕範圍，避免 URL 把 dotted mapped 形式改成十六進位後繞過檢查；IPv6 reserved `::/8`、ULA `fc00::/7`、link-local `fe80::/10`、multicast `ff00::/8` 與 documentation `2001:db8::/32` 須以數值遮罩判斷，public mapped IPv4 與一般 public IPv6 仍須放行。request-scoped timeout／abort 必須在 DNS 前生效，並以 race 保證忽略 signal 的 lookup 也無法讓呼叫端無限等待；DNS 前、DNS 後與每個 redirect 前都須檢查取消，晚到 DNS 結果不得建立 HTTP request。pinned lookup 必須遵守 Node `{ all:true }` 契約，lookup 也須收到 request signal；結束時清除 timer 與 external-abort listener。
- **外部下載須校驗**：`build.bat` 下載的每個可執行二進位（Node MSI、rustup-init.exe）安裝前必須比對 SHA256，不符即拒裝。
- **SOP 執行**：一般與 elevated PowerShell runner 均以 UTF-8 BOM 暫存 `.ps1` 搭配 `-File` 執行，保留中文、例外與 native exit code。一般路徑 timeout 必須終止 process tree；elevated process-tree 行為仍需獨立實機驗收。兩條路徑從建立暫存目錄到 `error`／`close`／timeout 都必須只有一次結算：runner 寫入或 `spawn()` 同步失敗時須拒絕並清理暫存目錄；共用 `finish()` 統一清除 timer 與暫存檔，後到的 `error`／`close` 不得重複結算或清理。一般 timeout 仍先呼叫既有 `terminateProcessTree()`，待 close 到達後經同一入口拒絕。Elevated launcher 另須在結果檔讀取失敗時拒絕，不得讓例外逸出非同步 callback；缺少結果檔時仍以 launcher exit code 為 fallback。一般 stdout／stderr data callback 內的 `log` observer 例外必須就地隔離，不得逸出 callback；stdout／stderr 累積與 500 ms throttle 不變，observer 嘗試後仍須更新 `lastLogTime`。此邊界只保護 runner 生命週期，不改變其他同步 `emit()` 語意，也不保證失敗 observer 的副作用完整。
- **SOP 目錄載入必須逐檔隔離**：`loadAllSOPs()` 逐一解析 `sops/<slug>/SOP.md` 時，單一檔案不可讀（`SOP.md` 實際為目錄而 `readFileSync` 拋 `EISDIR`、檔案鎖定或權限造成 `EACCES`／`EPERM`）只可跳過該檔並記錄警告，不得讓整個目錄載入失敗；健康 SOP 必須照常回傳。因所有正式 caller（`/api/sops`、`/api/recommend`、`POST /api/todo`、`/api/chat`、`/api/diagnostics`、CLI）都委派此 loader，隔離必須落在 loader 本身，不得只在個別路由補 try/catch。缺少整個 SOP 目錄仍是刻意硬失敗（`SOPs directory not found`），不得降級為空清單；`syncBundledAssets()` 會在啟動時重建該目錄。
- **經驗庫載入必須逐檔隔離**：`loadExperienceEntries()` 逐一 `statSync` 與 `readFileSync` 讀取 `exps/exp-YYYYMMDD.md` 時，單一檔案的 `stat` 或讀取失敗（`exp-*.md` 實際為目錄而拋 `EISDIR`、檔案鎖定或權限造成 `EACCES`／`EPERM`）只可跳過該檔並記錄警告（`console.warn` 與既有的 best-effort `fileLog`），不得讓整個清單讀取失敗。健康條目必須照常回傳，且 `experienceEntriesCache` 只能保存健康的結果，避免一次壞檔讓 `/api/exps` 之後每次輪詢都回 500 而讓經驗庫面板永久停擺。全部檔案都不可讀時回空清單而非 500；缺少整個 `exps` 目錄仍回空清單（前端輪詢時目錄可能尚未建立）。
- **經驗庫上下文注入必須逐檔隔離**：`loadExperienceContext()` 逐一讀取最多 10 個 `exps/exp-YYYYMMDD.md` 以注入 `/api/chat` 的經驗建議時，單一檔案讀取失敗（`exp-*.md` 實際為目錄而拋 `EISDIR`、檔案鎖定或權限造成 `EACCES`／`EPERM`）只可跳過該檔並記錄警告（`console.warn` 與既有的 best-effort `fileLog`），不得讓整回合的經驗建議變成空字串。健康檔案的段落必須照常分段、評分、排序與截斷；只有整個目錄層級失敗（`readdirSync` 或存在性檢查）才可沿用外層 catch 回 `''`。此注入在失敗時是靜默降級（回空字串），與 `/api/exps` 回 JSON 500 的表現不同，但兩者都不得因單一壞檔而抹除健康資料。
- **可重複資料操作不得被安裝態跳過**：備份 / 還原 SOP 的 Check 驗證來源後回 `$false`；不得使用 robocopy `/MIR` 或未確認範圍的遞迴刪除。Verify 必須逐檔確認相對路徑、存在性與大小；不支援安全復原時不得宣告 uninstall。
- **任務與聊天資料不可靜默遺失**：`tasks.json` 必須 temp-write + rename；task ID 使用 UUID；running task 不可刪除或整批 import 覆寫。同 session 並行聊天完成時須附加到最新歷史，不得用舊快照覆寫。
- **聊天請求 metadata 與歷史必須先正規化並有界**：`/api/chat` 在進入主 try 之前就會使用 `localChatSessionId`、`agentRunId` 與 `approvedActionId`，因此三者只接受字串（`agentRunId` 另允許有限數值），物件或 coercion trap 必須降為空值，不得讓 `String()` 在 try 之外拋錯變成 500。客戶端 `history` 必須以 `normalizeHistoryMessages()` 正規化後才做意圖推論與儲存；每份歷史只保留最近 6 輪，`localChatHistoryBySession` 最多 64 個 session 並以最近使用淘汰。Anthropic 傳輸層與其他 provider 一樣必須輸出正規化歷史。
- **任務輪詢必須拒絕晚回且只能由單一出口套用**：`loadTodo()` 每次啟動都遞增 `todoRequestSeq`，await 後只有仍等於最新序號的回應才可套用；最新啟動的失敗也必須阻止較早成功。每次接受有效快照都遞增 `todoStateGeneration`，讓快照套用前已啟動的舊輪詢失效。所有 runtime 替換 `todoList` 的路徑都必須經過 `applyTodoListSnapshot()`，由它驗證陣列、通知狀態變化、同步 Browser 安裝佇列與已知任務狀態後重繪；無效 payload 不得推進世代。直接 mutation 的成功回應依完成順序套用並使較舊輪詢失效，建立任務的 fallback 必須取自身 response 的快照。此前端守門不能撤回伺服器已接受的工作；伺服器尚無 revision／epoch，不得宣稱多個同時 mutation 已有全域總序。
- **清除聊天必須作廢擁有者分頁的在途請求**：清除 local chat 時，只有 request context 的 `sessionId` 等於被清除 session 且 controller 仍是目前 active controller，才可將其標記 `invalidated`、停止 agent-status polling、移除 thinking、abort transport 並立即釋放 local pending 鎖。一般聊天與 consent 在每個會寫入 session 或觸發任務 UI／執行的 await 後，以及 catch 分支，都必須先檢查 `invalidated`；晚到成功、API refusal、abort 與網路錯誤都不得重新填入已清除的 messages／history、顯示錯誤或改動 pending approval。清除另一個分頁不得取消發起分頁的請求。舊請求的 `finally` 只能清除自己的 controller／context，不得解除較新 replacement request 的忙碌狀態。此前端作廢不能撤回後端已接受的工作；尚未完成或已排程的 Chalkboard draft 另依下述 draft 身分規則作廢。
- **Chalkboard draft 必須拒絕晚回與過期排程**：`applyAgentChalkboardDraft()` 在 API await 前取得單調 generation，並以 generation、request abort signal 與 remote session ID 組成身分。新 draft、Clear／刪除目前頁、實際換頁、使用者 Add Page、有效 Undo／Redo、筆畫、selection cut、pending text 操作／commit 與實際套用的遠端圖片都必須使較早 draft 失效。API await 後、RAF 前、resize 後與 readiness retry 前都須重新檢查；remote draft 只能在其原有 session 仍為選取且 active 時渲染。renderer 自身的分頁必須使用 `preserveAgentDraft`，不得自我作廢。stale rejection 與 stale render failure 不得顯示或記錄；current refusal 仍可 local fallback，RAF／retry 的 current exception 必須被捕獲。遠端圖片與 draft 依最後實際發生的畫布變更獲勝。
- **匯出必須來自伺服器的完整任務**：清單類回應不含 `logs`，因此前端不得直接序列化 `todoList` 作為匯出內容。原生另存新檔失敗時的瀏覽器 fallback 必須改抓 `GET /api/todo/export`，以 `Array.isArray(payload.tasks)` 驗證後下載整份 `{ exportedAt, agentVersion, tasks }` wrapper（該端點不回 `success` 欄位）。驗證失敗或請求失敗必須在工作日志顯示錯誤，不得只寫 console；原生成功與使用者取消都不得再觸發 fallback。
- **匯入必須先驗證再取代**：`POST /api/todo/import` 整批取代 `todoList` 並立即落地，因此必須在寫入前驗證每個元素（非 null 且非陣列的物件、`id` 為非空字串且不得重複、`title` 為非空字串、`description`／`skillId`／`category`／`dynamicCmd` 若存在則只能是字串或 null、`action` 若存在只能是 `install`／`uninstall`、`progress` 若存在必須是 0–100 的有限數值、`createdAt`／`completedAt` 若存在只能是可解析日期字串或 null、`logs` 若存在必須是陣列且每項只能是字串或非 null 物件、`status` 若存在必須是 `pending|running|success|failed|skipped`）。任一不合格必須整批拒絕並指出 `tasks[index]`（log 條目另指出 `logs[j]`）與原因，既有清單與 `tasks.json` 不得被改動——不良元素一旦落地，清單與詳情端點會在每次輪詢拋錯，且重啟也無法復原。驗證後必須套用與啟動相同的 `reconcileInterruptedTasks()`：本行程沒有任務在跑，匯入的 `running` 一律視為已中斷。
- **啟動載入必須先淨化持久化任務**：`loadTasks()` 不得原樣信任 `tasks.json`。解析成功後須以 `sanitizeLoadedTasks()` 丟棄非物件或陣列的元素、空白或非字串 `id`、空白或非字串 `title`，重複 `id` 只保留第一筆，其餘計數並記錄；淨化後的清單才可進入復原、reconcile、端點與聊天上下文。`todoList` 不是陣列時必須重置為空並在復原 guard 通過後落地修復；`undefined`／`null`／缺少鍵視為空清單且不得重寫檔案。健康的任務檔與缺少 `todoList` 的檔案啟動後位元組不得改變；JSON 解析失敗沿用既有行為，不宣稱已修復。復原 sidecar 不可讀時仍可在記憶體淨化，但必須在 `recovery.ready` 之前返回，不得 reconcile、`saveTasks()` 或 `clearRunLog()`，磁碟位元組保持原樣；淨化結果的落地失敗只記錄 `reportTaskPersistenceFailure`，不得阻止 server 建立。
- **任務詳情必須容忍既有壞資料**：`loadTasks()` 啟動時會丟棄不可用的任務元素，但不會深入驗證單一任務的 `logs`，因此已存在的 `tasks.json` 仍可能含 `null` log 條目或非陣列 `logs`。`renderTaskModalBody()` 不得對此拋錯：非陣列視為無記錄，nullish 條目略過，舊版字串條目以 `info` 顯示，物件條目沿用 `level` / `message`。此為渲染層容錯，不得放寬匯入邊界驗證。
- **共用詳情視窗必須隔離非同步回應**：`showTaskModal()` 在 await 前先登記唯一 request object；只有 `activeDetailModal === request` 時才可套用完整任務或顯示內容。開啟另一個任務、經驗或診斷視窗會替換該 object，關閉則設為 `null`。`openDiagnosticsModal()` 的成功與失敗分支也必須使用相同身分守門，晚到結果不得覆蓋較新的視窗或重新開啟已關閉的 overlay。診斷 request object 必須保留 `status`、成功 `data` 或失敗 `error`，讓語系重繪使用同一份狀態而不重新請求。
- **建立任務只探測被選到的 SOP，失敗必須可見**：`POST /api/todo` 只需要 `matchedSOP` 的安裝態，呼叫端帶 `action` 時連這一次都不需要；不得為了建立一筆任務而 annotate 全部 SOP（每支 Check 都是一支子程序）。全量探測只屬於 `GET /api/sops`、`/api/recommend` 與 `/api/chat`。`api()` 把網路與非 JSON 錯誤包成 `{ success:false, error }` 回傳，因此加入／刪除任務的失敗必須寫進工作日誌並附上伺服器原因，不得只有 `if (data.success)` 而靜默返回。
- **所有 API 錯誤必須是 JSON，且不得外送 stack**：`/api/*` 的任何失敗（路由 handler 拋錯、body-parser 解析失敗、router 解碼失敗、未匹配端點）都必須回 `{ success:false, error }`，不得落到 Express 預設的 HTML 錯誤頁或 HTML 404。前端 `api()` 的 `res.json()` 遇到 HTML 只會得到「Unexpected token '<'」，真正原因（ENOSPC / EPERM）完全看不到。全域 error middleware 必須掛在所有路由之後，保留 `err.status` / `err.statusCode` 的 4xx–5xx 原值（JSON 語法錯誤是 400，不得一律蓋成 500），`res.headersSent` 時交回 `next(err)`；完整 stack 只寫進本機 `debug.log`。未匹配的 `/api/*` 由專屬 JSON 404 出口處理，訊息需帶 method 與完整路徑；非 API 路徑與靜態檔案不受影響。
- **持久化失敗必須回滾記憶體狀態**：`POST /api/todo` 與 `DELETE /api/todo/:id` 在 `saveTasks()` 拋錯時，必須把剛 push 的任務收回 / 把剛 filter 掉的任務還原，再回 500 JSON 並附最新 `publicTodoList()`。不得留下「畫面看得到、重啟後消失」的幽靈任務，也不得留下「畫面已刪除、重啟後又出現」的未落地移除。
- **執行開始寫檔失敗必須回滾並可立即重試**：`POST /api/execute/:taskId` 在設定 `running`、清空 logs 後，若第一次 `saveTasks()` 拋錯，必須還原任務原本的 `status`、`progress`、`logs` 與 `completedAt`，並把 `runningSOP` 還原為先前值，再 rethrow 讓全域 JSON 出口回 500。不得留下本行程沒有 executor、卻永遠顯示 running 的任務；儲存恢復後同一任務必須能立即重試。
- **診斷日誌必須是 best-effort**：`appendDebugLog()` 本身可能因磁碟滿或檔案被鎖住而拋錯，因此 `fileLog()` 必須包 try/catch。錯誤處理路徑自己拋錯會蓋掉真正的錯誤，讓全域 JSON 出口失效。
- **模型名稱必須是字串**：`POST /api/llm/model` 的 `modelName` 非字串或去除空白後為空時必須回 400，不得賦值給 `currentModel` 或寫入 config。
- **LLM 設定寫檔失敗不得宣稱已儲存**：`saveConfig()` 不得吞掉寫檔錯誤，否則 `updateProviderSettings()` / `setCurrentModel()` 已改完模組層設定、磁碟卻沒改，端點仍回 `success:true`，重啟後使用者的 Provider、Base URL、API Key 與 Vision Model 全部消失。兩個函式都必須先快照再套用，`saveConfig()` 拋錯時還原所有被指派的欄位（`updateProviderSettings()` 是七個）並 rethrow；`POST /api/llm/config` 與 `POST /api/llm/model` 必須回 500 JSON 帶真實原因，前端設定視窗保持開啟、模型選單把失敗寫進工作日誌。
- **設定檔必須原子置換**：`config.json`、`tasks.json` 與 `remote-profile.json` 都必須 temp-write + rename，不得直接 `writeFileSync` 覆寫。原地覆寫會先把既有檔案截斷成 0，寫到一半失敗（行程被砍、磁碟滿、斷電）就留下半截 JSON，`loadConfig()` 解析失敗後靜默退回預設值，API Key 沒有備份可還原。暫存檔必須與目標同目錄（rename 不跨磁碟區）並帶 pid（避免兩個行程互相覆寫）；`config.json` 在 rename 前必須 `fsync`，否則斷電後可能「檔名已換、資料未落地」。三者寫入／rename 失敗時都只能清掉自己 pid 的暫存檔，不得刪除其他 pid 可能仍在使用的檔案。
- **原子暫存檔必須在啟動時保守清理**：`config.json.<pid>.tmp`、`tasks.json.<pid>.tmp` 與 `remote-profile.json.<pid>.tmp` 在正常清理沒機會執行的強制結束後可能殘留。啟動時只能刪除「檔名完全符合 `<base>.<正整數PID>.tmp`、`Dirent.isFile()` 為真、不是目前行程、且 `process.kill(pid, 0)` 確認回報 `ESRCH`」的檔案；PID 仍活著、無法確認存活（例如 `EPERM`）、目錄或符號連結都必須保留。不得用 mtime、檔名模糊前綴或全目錄 `*.tmp` 刪除，因為 PID 重用與其他行程正在寫入都可能造成資料遺失。
- **背景自動選模的存檔失敗不得影響就緒判定**：`checkOllamaStatus()` 把 `currentModel` 換成 `DEFAULT_MODEL` 後的 `saveConfig()` 必須是 best-effort。讓錯誤往外拋會被外層 `catch (tagsErr)` 接住並跳過 `status.modelReady = true`，已存在的模型會被判為未就緒。
- **chat 內的模型切換失敗不得中斷整段回覆**：`SWITCH_MODEL` 分支位於 `/api/chat` 的 async handler 內且沒有外層 try/catch，`setCurrentModel()` 拋錯時必須就地接住、把原因放進 `actionSummaries` 回覆使用者，不得讓全域 JSON 出口把整段 chat 變成 500。失敗時不得設定 `hasActionTaken`（它只決定要不要 `saveTasks()`）。
- **客戶端讀檔與圖片解碼失敗必須可見**：`FileReader` 的 `onerror` 不是 `onload` 的一部分，未接時讀檔失敗（權限、檔案被移走、I/O 錯誤）會完全沒有回饋。任務匯入與 Chalkboard 圖片上傳都必須註冊 `reader.onerror`，把 `reader.error?.message`（無訊息時 `Unknown error`）一起寫進工作日誌的 error 等級；Chalkboard 另需 `img.onerror` 攔截「讀得到位元組但無法解碼」的檔案。失敗時不得送出請求、不得改動畫布，且必須重設 file input 讓使用者能重試同一個檔案。
- **執行狀態不得跨重啟殘留，且有效終端 checkpoint 優先於中斷判定**：`runningSOP` 只存在記憶體，但成功或崩潰路徑必須在最終 `saveTasks()` 前，把最後一筆 log 與有效的 `outcome: { status, completedAt }` 追加到 run-log sidecar；outcome 只接受 `success`／`failed`／`skipped` 與可解析完成時間。`loadTasks()` 必須先套用有效終端 outcome，再把殘留的 `running` reconciled 為 `failed`、保留 logs 與 progress、補中斷記錄且不得捏造 `completedAt`。復原結果必須成功寫回 `tasks.json`；健康的任務檔不得在啟動時被重寫。
- **中斷執行必須留下診斷記錄，且 persist 成功前不得清除 sidecar**：`saveTasks()` 只在執行開始與結束時呼叫，因此執行期間的 `task.logs` / `progress` 必須另外以 append-only JSONL（`%APPDATA%\visual-agent\running-task.jsonl`，每筆 `{ taskId, progress, entry }`，終端記錄另帶選用 `outcome`）落地，只追加新增的那一行，不得為了 checkpoint 整份重寫 `tasks.json`。`log` / `ui:message` 各追加一筆，`phase:start` 追加 progress-only 記錄；解析必須逐行寬容，半截的最後一行、不同 `taskId` 與無效 outcome 都跳過，不丟棄整份。執行開始前與執行結束後都只在 `saveTasks()` 成功後才可清除 sidecar；最終存檔失敗必須 catch、記錄可見 error 並保留 sidecar，不得逸出非同步 finalization。啟動恢復存檔失敗也必須保留原磁碟內容與 sidecar、記錄可見 error，且不得阻止 server 建立。新任務啟動前若仍有 sidecar，必須先保存目前狀態並成功清除，否則拒絕啟動且不得修改任務或建立 executor。append 仍為 best-effort；若終端 append 與最終存檔同時失敗，不保證能還原精確終端狀態。不得以截斷 `task.logs` 作為成長控制手段。**sidecar 讀取失敗時不得視為已復原**：啟動與新任務 pre-flush 共用同一 guard，必須保留原磁碟內容、任務狀態與 sidecar，不得 reconcile、保存或清除，並記錄全域可見 error；後續重啟或新任務必須重試，成功讀取後才可套用 logs／progress、reconcile、persist 與 clear。
- **Agent Loop 必須有總上限**：每個 `/api/chat` 請求在入口建立單一 `AgentLoopBudget`，首輪 ACTION、自動即時資訊搜尋 / 抽取、迴圈工具與每輪 LLM 呼叫共用最多 8 turns、12 次工具、180 秒 deadline，並抑制重複完整 ACTION；待確認的系統變更動作不得佔用工具額度。LLM 與頁面抓取 timeout 必須使用剩餘 deadline，外部 abort 必須傳到 streaming reader、搜尋、抽取、`fetch_title` 與瀏覽器 fallback。提前 return 的專用工作流（手動 Browser Use API、財報活頁簿、遊戲攻略）必須接收 abort，但仍使用各自 timeout，不得宣稱這些分支與一般 chat 共用同一預算；Playwright 已發出的導覽仍可能等到自身 timeout。
- **Remote AI 回覆必須可取消、有界且不得留下未處理拒絕**：`src/remote-ai-queue.js` 必須做到同 session 串行、不同 session 並行，每個 session 最多容納 4 項（含正在執行者），超出容量必須立即拒絕且不得啟動；每項工作各有 `AbortController`。190 秒期限從 enqueue 起算，排隊時間也計入預算，開始執行時不得重新取得完整 190 秒；期限到達必須先 abort（若已開始）再拒絕呼叫端，已過期但尚未開始的工作不得執行，signal 並須傳給 `llm.chatWithLLM()` 與 `getSystemHealth()`。session 變為非 active 時必須取消 active 工作，已排隊與取消世代尚未排空時新加入的工作不得啟動。工作開始、非同步步驟後與送出前都必須檢查 signal / session 狀態，晚回結果不得寄給已斷線 session 或覆蓋逾時結果。內部不得保存會繼承拒絕且無人接手的 queue tail；呼叫端 result 仍須拒絕可見錯誤，立即拒絕的 promise 也要有拒絕處理者。清理 Map 時必須比對 queue 身分，較早工作完成不得刪掉仍有排隊工作的 session。仍 active 的失敗必須送出可見錯誤，但仍有 accepted 工作時不得提前送 idle；斷線取消應靜默忽略。逾時只放棄當前期的工作，不取消後面仍合法的排隊工作。
- **過期項目結算不得重入後續排程**：`settle()` 會遞迴呼叫 `startNext()`，因此 `startNext()` 發現並結算已過期項目後必須立即 `return`，不得以舊的迴圈狀態繼續 `continue`。否則遞迴呼叫可能已啟動下一項，外層又啟動第二項，破壞同 session 串行、讓取消遺漏其中一項，並使 `isBusy()` 在仍有工作執行時誤報 idle。
- **硬體探測必須可取消且保留共用語意**：`getSystemHealth({ signal })` 讓每個可取消呼叫端各自拒絕，不得因一個遠端請求取消而中斷共用的 UI 探測或其他訂閱者；沒有不可取消呼叫端且最後一個可取消訂閱者離開時，才 abort 內部 controller 並移除 Map 項目。未帶 signal 的呼叫端仍取得原始共用 promise／結果物件。內建 `hardware-info.js` 與 `temperature-monitor.js` 必須把 signal 傳給 `execFile()`，並在 await 前後檢查，取消後不得再跑 fallback 或記成一般外掛失敗。自訂外掛若忽略第二參 `{ signal }`，不得宣稱其內部工作可被強制停止。硬體狀態回覆必須沿用已取得的 health context，不得為同一回答重複探測。
- **遠端狀態輪詢必須以請求序號保序**：`loadRemoteProfileAndState()` 每次啟動都遞增 `remoteStateRequestSeq`，await 後只有仍等於最新序號的回應才可更新 `lastRemoteStateTick`、套用 profile／sessions 或觸發斷線通知、邀請、分頁與 Chalkboard 副作用。不得只比較伺服器 tick：tick 是 process-local，後端重啟後較低 tick 是合法新狀態。最新啟動的請求即使失敗，也必須阻止較早的成功晚回套用；循序 full／`unchanged` 回應仍須更新游標但不重繪。
- **LLM 狀態輪詢必須以請求序號保序並抑制過期副作用**：`checkLLMStatus()` 每次啟動都遞增 `llmStatusRequestSeq`；success await 後與 catch 分支都必須先確認仍是最新啟動者，才可更新 `lastLLMStatusSignature`、呼叫 `updateLLMIndicator()`、記錄失敗、顯示 welcome／ready log 或刪除 pending 的 `rec_install_ollama`／`rec_pull_llm_model`。最新啟動的失敗必須阻止較早 success 復活就緒狀態或清理失敗狀態仍需要的 bootstrap tasks；過期 rejection 也不得清 signature、記錄錯誤或覆蓋較新 success。循序輪詢與相同 payload 不重寫 DOM 的簽章去重維持不變；此前端守門不撤回伺服器已接受的探測或模型工作。
- **側邊欄三份清單必須各自以請求序號保序**：`loadRecommend()`、`loadSops()`、`loadSkills()` 必須分別遞增 `recommendRequestSeq`、`sopRequestSeq`、`skillRequestSeq`，不得共用序號而誤壓制不同清單的合法並行回應。success await 後與 catch 分支都必須先確認仍為該清單最新啟動者，才可更新清單、簽章、重繪、`hideSplash()` 或記錄錯誤。舊 success 不得覆蓋新快照，最新失敗必須阻止較早 success，過期 rejection 不得干擾較新結果。循序載入與相同 payload 不重建 DOM 的既有簽章去重維持不變；此前端守門不中止後端已接受的請求。
- **Remote Chalkboard 必須保序、分 session 且回收已刪除 session 的追蹤資料**：state 攜帶 per-session revision，前端只套 incoming，拒絕舊 revision；revision、async image-load token、legacy message ID 與 in-flight message ID 都必須以 session 為邊界，相同 legacy ID 不得跨 session 互相抑制。`loadRemoteProfileAndState()` 只有在最新啟動的完整狀態成功套用後，才可清除已從 `sessions` 消失的 session 之上述追蹤資料、Chalkboard 開啟標記與斷線通知標記；`unchanged`、失敗與 stale 回應都不得觸發清理。僅斷線但仍保留在完整狀態中的 session 必須繼續保留 replay 防線。刪除 session 時必須清除其最新 load token，讓晚到的 Image callback 在 renderer 前失效；若忙碌佇列屬於被刪除 session，必須釋放完整訊息（含 base64 圖片）與 retry timer，但不得影響其他 session 的佇列或計時器。
- **Browser 分頁快照不得重疊、亂序或整份重送**：`ensureBrowserSession()` 必須共用同一個進行中的開啟 promise，不得讓並行呼叫各自 `newContext()` 而洩漏前一組 page。`GET /api/browser/session/snapshot` 一律回 `snapshotHash`；帶 `?since=<上次收到的雜湊>` 且截圖位元組相同時只回 `unchanged: true` 與雜湊，不重送 base64。前端輪詢必須有 in-flight 守衛，使用者導覽 / 上一頁 / 重新載入期間以計數器暫停輪詢，且只有使用者操作可推進序號，晚到的舊快照不得覆蓋較新的導覽結果。伺服器每次輪詢仍會實際截圖，不得宣稱省下截圖成本。
- **Browser Stop 必須作廢並回收晚建資源**：Stop 必須先遞增 session generation、等待 pending creation，再清理實際持有的 page／context／browser；launch、`newContext()`、`newPage()` 每個 await 後都須檢查 generation。資源在全部檢查通過前不得寫入共用 session；被作廢的 start 必須自行關閉其晚建立資源並回失敗。Stop 期間的新 start 必須等待清理後另開 session，不得加入已作廢的 launch，也不得被舊 Stop 關掉；重複 Stop 共用同一個清理 promise。
- **OAuth cache 不得混用憑證**：token cache key 必須包含 token URL、client ID、client secret、scope、audience。
- **桌面發佈設定不得漂移**：Tauri bundle version 採曆年後兩碼（2026 → `26.8.7`、2027 → `27.x`），確保 WiX / MSI 可接受（`major ≤ 255`）且逐年單調遞增；`package.json.version` 保留完整曆法版本（`2026.8.7`），App 內顯示版本經 `/api/meta` 取自 `package.json`，`src-tauri/Cargo.toml` 維持 `0.1.0`。`test/release-config.test.js` 驗證 `bundleMajor ≤ 255`，不得改回要求 bundle 與 `package.json` 完全相等。CSP 不得為 `null`。現階段因既有 inline script/style 保留 `unsafe-inline`，但 script 僅限 self，並禁止 object / frame / 外部表單送出。`pkg.assets` 必須包含 `sops/**/*`、`skills/**/*`、`plugins/**/*`、`public/**/*`。
- **API Key**：供設定視窗回填與儲存，故 `GET /api/llm/config` 回傳完整值；LAN 暴露面由 loopback 綁定阻絕，本機瀏覽器跨來源讀取由 Origin 檢查與 token 阻絕。不得以 mask 回傳導致設定視窗把真 key 覆寫成遮罩值。
- **本機 coding CLI 委派必須是確定性前門且受 consent 約束**：`!cli` 由 `/api/chat` 直接解析，不得呼叫 LLM、不得載入 SOP、不得落入 Browser／硬體分支，回覆固定為 `{ success, reply, suggestions: [], task: false, llmUsed: false, coding }`，設定或執行失敗一律轉為可讀的本地化字串，不得變成 500。模型提案的 `DELEGATE_CODE` 屬 `SYSTEM_CHANGING_ACTION`，必須先回 `pendingActions`，經一次性 `approvedActionId` 確認後才以已批准參數執行。只有 `claude` 與 `codex` 開放委派；`gemini`／`qwen`／`copilot` 僅偵測陳列（提示必須經 npm `.cmd` shim 以 argv 傳遞，無法安全引號化），`opencode` 僅偵測陳列（修改能力依賴其自身 `opencode.jsonc`，不在授權範圍）。提示一律走 stdin（`claude -p --output-format json`、`codex exec - --json --sandbox read-only|workspace-write`），argv 只含靜態參數；Windows `.cmd`／`.bat` 以 `cmd.exe /d /s /c "<path>" <static args>` 啟動，使用者文字永不進入 cmd.exe。不得提供 permission-bypass 旗標（`--dangerously-bypass-approvals-and-sandbox`、`--yolo`、`--auto`、`--allow-all` 等）；edit 模式只在使用者明確輸入 `!cli edit` 或批准 `DELEGATE_CODE mode="edit"` 時開啟。工作區必須是既存的絕對資料夾，且必須先完成保護清單檢查（拒絕 UNC、磁碟根目錄、`SystemRoot`、`Program Files`、`Program Files (x86)`、`ProgramData`、`APPDATA`、`LOCALAPPDATA`）再檢查存在性；不做 `realpathSync`，symlink／junction 可繞過保護清單屬已知限制。每次呼叫上限 15 分鐘，逾時或聊天 Stop 必須以 `taskkill.exe /PID <pid> /T /F` 終止程序樹；stdout 上限 256 KiB，stderr 上限 64 KiB。結束後以 `git status --porcelain` 只回報相對執行前的新增差異，非 git repo 必須明確標示未檢查。設定存於 `%APPDATA%\visual-agent\coding-delegate.json`，預設關閉、丟棄未知鍵、以 tmp + rename 原子寫入。

---

## 3. API 端點

- 除 `GET /api/meta` 外，下表及其他 `/api/*` 端點均須帶 `X-Visual-Agent-Token`；token 由 `/api/meta.localApiToken` 提供。
- `POST /api/chat` 可接收 `localChatSessionId`、`agentRunId`、`approvedActionId` 與 `chalkboard`。AI 提出的系統變更動作以 `pendingActions` 回傳；使用者確認後重新送 `/api/chat`，只帶同一 session、history 與一次性 `approvedActionId`。帶 `approvedActionId` 時後端必須忽略 request 的 `message` 與 Chalkboard，直接執行 store 內的原始 ACTION；前端不得改送另一段 ACTION 取代原批准內容。
- `POST /api/chat` 的 `!cli` 前門（本機 coding CLI 委派）不經 LLM、不載入 SOP、不進 Browser／硬體分支，回覆固定為 `{ success, reply, suggestions: [], task: false, llmUsed: false, coding }`。

| Method | Path | 功能 |
|--------|------|------|
| GET | `/api/meta` | 取得版本、runtime 狀態與本機 API token |
| GET | `/api/diagnostics` | 取得健康快照（需 token，不重新載入或改寫任務） |
| GET | `/api/agent-status/:runId` | 查詢 Agent Loop 進度 |
| GET | `/api/todo` | 取得工作清單（不含各任務 `logs`） |
| GET | `/api/task/:taskId/status` | 取得單一任務完整內容（含 `logs`），供詳情視窗與診斷使用 |
| POST | `/api/todo` | 新增任務（只解析被選到 SOP 的安裝態；帶 `action` 時不探測） |
| DELETE | `/api/todo/:id` | 刪除非 running 任務並回傳最新 `todoList`；running 任務拒絕刪除 |
| POST | `/api/execute/:taskId` | 執行任務 |
| GET | `/api/recommend` | 取得推薦清單（含 sopId）|
| GET | `/api/skills` | 取得 Skills 清單（`slug` / `name` / `description` / `tags` / `category` / `source`；`source` 決定前端來源分群，不得省略）|
| GET | `/api/llm/status` | Ollama 狀態 + 模型就緒狀態 |
| GET | `/api/llm/config` | 取得 LLM Provider 設定 |
| POST | `/api/llm/config` | 更新 LLM Provider 設定 |
| POST | `/api/chat` | AI 對話（LLM 優先）|
| GET | `/api/logs` | 全域執行日誌（`?since=` 為上一筆 `seq`，只回更新的項目；緩衝僅留最新 500 筆，游標超出範圍或落在已丟棄區段時回 `reset: true` 與全部日誌） |
| GET | `/api/browser/session/snapshot` | Browser 分頁快照（`?since=` 為上次收到的 `snapshotHash`；畫面相同時只回 `unchanged: true` 與雜湊，不含 base64） |
| POST | `/api/todo/import` | 匯入任務清單（回傳最新 `todoList`，同樣不含 `logs`）；有 running task 時拒絕整批取代；元素或 log 條目不良時整批拒絕且不寫檔；匯入的 `running` 任務會被 reconciled 為 `failed` |
| GET | `/api/todo/export` | 完整匯出 payload `{ exportedAt, agentVersion, tasks }`（含各任務 `logs`，**無 `success` 欄位**）；瀏覽器 fallback 匯出必須使用此端點 |
| POST | `/api/todo/export-file` | 以原生 Windows 另存新檔寫出完整匯出檔；使用者取消時回 `cancelled` |
| GET | `/api/remote/profile` | 取得本機遠端身分 profile |
| POST | `/api/remote/profile` | 更新本機遠端身分 profile；已知欄位非字串時回 400 JSON，寫入前正規化並只保留 5 個已知鍵 |
| GET | `/api/remote/state` | 遠端 session 與待確認邀請（`pendingApprovals` 僅 7 欄摘要）；`?since=` 與目前版本相同時只回 `unchanged` |
| GET | `/api/coding/agents` | 偵測 `claude` / `codex` / `gemini` / `qwen` / `copilot` / `opencode` 與委派設定（工作區、代理、`canDelegate`） |

---

## 4. SOP 與 Skills 腳本格式 (AgentSkills.io 相容)

### 4.1 Skills 腳本規範
Skills 的目錄架構與 `SKILL.md` 的語法，**嚴格遵守 [agentskills.io/specification](https://agentskills.io/specification)** 規範。
這確保了我們寫的 Skills 不僅能在 Visual Agent 本身運作，**也能與生態系中其他遵循同一標準的 AI Agent 互相相容與共享**。

- 目錄格式：`skills/<slug>/SKILL.md`
- Markdown 頂端必須具備合規的 YAML Frontmatter：
  ```yaml
  ---
  name: tool-slug-name
  description: 告訴 AI 何時該使用這個技能，以及這個技能的關鍵字
  license: MIT
  compatibility:
    - windows
  metadata:
    tags: ["system", "tool"]
  ---
  ```
- **巢狀欄位必須被解析**：`category` 與 `tags` 依規範縮排在 `metadata:` 底下，解析器不得只比對行首鍵（否則全部 skill 的 tags 會變空、category 退回 `Skills`）。頂層鍵優先於巢狀重複鍵；`tags` 同時接受 `["a", "b"]`、逗號分隔與空白分隔關鍵字，block 清單（`- item`）保留多字詞項目。
- **解析單一出口**：frontmatter 解析集中在 `src/pure.js` 的 `parseSkillFrontmatter()`，`loadSkillDocuments()` 不得自行以 regex 重推欄位；`source` 的 `hermes-` 前綴 fallback 留在 server。

#### 4.1.1 Skills 來源（source）欄位
- `source: visual-agent`（預設）：Visual Agent 原生 skill，針對 Windows 本地操作優化。
- `source: hermes-agent`：從 [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent) 轉換而來，涵蓋更廣泛的 AI/開發/創意領域（共 19 個）。

**重要澄清**：Skills（無論來源）均屬於 **AI 知識增強層**，不含可執行步驟。若需執行系統操作，請使用 **SOP**。

| 類型 | 目的 | 可執行 | 觸發方式 |
|------|------|--------|----------|
| Skill | AI 知識增強 | ❌ | AI 對話時按需注入 |
| SOP | 系統操作腳本 | ✅ | 工作清單執行 |

### 4.2 SOP 腳本規範
SOP 同樣延續目錄化精神 (`sops/<slug>/SOP.md`)，但內部為我們獨有的 Check / Install / Verify 三段式強固結構：

```markdown
1. 基本資訊 (Metadata)
ID: sop_id
名稱: 顯示名稱
分類: 分類名稱
風險等級: 低|中|高

2. 需求環境 (Prerequisites)
OS: Windows 10 / 11
權限: 一般使用者 | 需要 Administrator
網路: 否 | 必須

3. 執行流程 (Execution Steps)

第一階段：環境檢測 (Check)
指令 (PowerShell):
```powershell
# 回傳 $true 表示已完成，跳過安裝
$false
```

第二階段：安裝 (Install)
指令 (PowerShell):
```powershell
UI 顯示內容: 「人類可讀的進度說明」
# 實際 PowerShell 指令
```

第三階段：驗證 (Verify)
指令 (PowerShell):
```powershell
# 回傳 $true 表示成功
$true
```

4. 自動排錯邏輯 (Error Handling)
錯誤代碼 / 訊息,可能原因,AI 自動修復行動
0x80070005,沒有管理員權限,1. 請求以系統管理員身分執行
```
*(為排版顯示，上述反引號中加入了空白，實際使用時需移除空白)*

存放與掃描位置：
- 開發時：`skills/<slug>/SKILL.md` / `sops/<slug>/SOP.md`
- 執行時：`%APPDATA%\visual-agent\skills\` / `%APPDATA%\visual-agent\sops\`

### 4.3 Executor 輸入結構（所有 SOP 來源一致）

`SOPExecutor.execute()` 只讀 `sop-parser` 產出的結構，任何在程式內動態組出的 SOP（例如 `task.dynamicCmd` 的虛擬 SOP）都必須符合同一形狀，不得自創欄位：

- `sop.steps.{check,install,uninstall,verify}`，每個 phase 為 `{ commands: [], expectedResult, uiMessage }`。
- `commands` 是**字串陣列**（parser 已把同一 code block 的多行 join 成一個字串）；executor 會對每個元素呼叫 `.trim()`，物件形狀的 command 會直接拋錯。
- 人類可讀的進度說明放在 `step.uiMessage`（executor 以 `ui:message` 事件送出），不是 command 陣列裡的 `{ type: 'ui' }` 物件。
- `sop.errorHandling` 為陣列。`phases` 只是 executor 的**結果**欄位，不是輸入。
- 空的 `check` / `verify` 代表不做前置檢查與事後驗證，executor 會直接以 action 階段的結果判定成功；action 階段沒有 commands 則必須明確報錯，不得靜默成功。

---

## 5. 未來規劃

### 下一階段必要驗收（2026.10.28 尚未完成）
- [ ] UAC elevated runner 的 timeout 與整棵 process-tree 終止實測。
- [ ] 兩台實機的 Chalkboard revision / session 隔離、遠端停止與重連測試。
- [ ] Vision Model 與 Agent Loop web research（真實 Provider / 網路）的端對端測試。
- [x] consent button 的端對端行為測試（2026.10.28 第二階段：隔離 harness + 真實 HTTP / 瀏覽器，涵蓋跨分頁、重複點擊、Stop 競態）。
- [x] Agent Loop 預算涵蓋首輪 ACTION 與自動即時資訊抽取（2026.10.28 第二階段：請求級 `AgentLoopBudget`，scripted HTTP 測試驗證 13 個首輪動作只執行 12 次、抽取與搜尋共用額度、deadline 到期後首輪工具為 0）。提前 return 的專用工作流與 in-flight HTTP 中止仍待補。
- [ ] 以最新 `pkg.assets` 重建 sidecar / Tauri EXE，於乾淨 Windows 驗證 Skills、Plugins、CLI、Chromium 安裝與 CSP。
- [x] 抽出可獨立測試的 SOP 模板、LLM 協定與前端 i18n 套用層（2026.10.28 第三階段：`src/agent/sop-templates.js`、`src/llm/protocol.js`、`app.js` 的 `applyLocaleTo*`）。
- [x] 集中 Windows 另存新檔流程、清除確認無引用的舊版工作流，並修正任務匯出 `agentVersion`（2026.10.28 第四階段：`src/native-dialogs.js`、`buildTaskExportPayload()`）。
- [x] SOP 解析可獨立測試、SOPExecutor 純方法與 Remote socket 註冊去重（2026.10.29 第五階段：`parseSOPContent()`、`attachSocketHandlers()`、`test/sop-parser.test.js`、`test/sop-executor-pure.test.js`）。
- [x] 修正 CLI 無參數時的 `listSkills` 未定義錯誤，並清除未使用的匯入與變數（2026.10.29 第六階段：`listSOPs()`、`test/cli.test.js`）。
- [x] 修復任務匯入端點與 payload 落差，並移除 Remote 已停用功能的死碼（2026.10.29 第七階段：`/api/todo/import`、`test/todo-import.test.js`、`test/task-import-ui.test.js`）。
- [x] 收斂 Agent Loop 三處重複的來源摘要、SOP 加入任務 payload 與四個僅模組內使用的匯出（2026.10.29 第八階段：`formatExtractedSourcesSummary()`、`queueSopTodo()`）。
- [x] 補齊介面缺漏的翻譯鍵並新增字典掃描測試（2026.10.29 第九階段：經驗庫 4 鍵、`tabs.emptyMessage` 共用、`test/i18n-keys.test.js`）。
- [x] 收斂動作分支重複建立的 SOP 任務物件與模型清單快取條件（2026.10.29 第十階段：`buildSopTask()`、`shouldUpdateModelCache()`）。
- [x] 經驗庫輪詢不再無條件重繪，並修正英文介面日期格式（2026.10.29 第十一階段：`buildExpsRenderSignature()`、`switchBottomTab` / `updateLocaleUI` 觸發重繪）。
- [x] 工作清單輪詢比對簽章後才重繪（2026.10.29 第十二階段：`buildTodoRenderSignature()`）。
- [x] 經驗庫讀取改以檔案簽章快取，模型清單錯誤文字補跳脫（2026.10.29 第十三階段：`experienceEntriesCache`、`escapeHtml(provider)`）。
- [x] 工作日誌輪詢改為增量回傳（2026.10.29 第十四階段：`/api/logs?since=`、`selectLogsForClient()`、`pollLogs()`）。
- [x] 遠端工作階段控制列比對簽章後才重建（2026.10.29 第十五階段：`lastRemoteSessionListSignature`）。
- [x] 硬體探測去除重複外掛執行與多餘的 GPU `Get-Counter` fallback（2026.10.29 第十六階段：`sortPluginFiles()`、`PLUGIN_ORDER`、`hardware-info.js`）。
- [x] 經驗庫只在面板可見時輪詢，切換或展開時補抓（2026.10.29 第十七階段：`isExpsPanelVisible()`、`switchBottomTab` / `expandLog` / `toggleLog`）。
- [x] 推薦清單資料未變時不重建側邊欄（2026.10.29 第十八階段：`lastRecommendSignature` / `lastSopSignature` / `lastSkillSignature`，清單或安裝狀態改變仍立即重繪）。
- [x] AI 狀態列未變時不重寫 DOM（2026.10.29 第十九階段：`lastLLMStatusSignature`，輪詢失敗會清空簽章以重新套用）。
- [x] 任務清單回應省略 `logs`，詳情與匯出保留（2026.10.29 第二十階段：`publicTodoList()`、`GET /api/task/:taskId/status`、`showTaskModal()` 開啟時補抓）。
- [x] 遠端狀態輪詢在版本號未變時只回版本號（2026.10.29 第二十一階段：`remoteStateTick` 改為遞增版本、`GET /api/remote/state?since=`、前端 `lastRemoteStateTick`；任何 `touchRemoteState()` 變更仍回完整內容）。
- [x] 硬體探測重疊時共用同一次外掛執行（2026.10.29 第二十二階段：`getSystemHealth()` 進行中共用 promise、實際流程移入 `collectSystemHealth()`、測試以 `options.pluginDirs` 注入假外掛）。
- [x] 日誌輪詢不重複請求，後端重啟後自動重置游標（2026.10.29 第二十三階段：`logPollInFlight`、`selectLogsForClient()` 的 `since > 筆數` → `reset: true`、`pollLogs()` 清空面板）。
- [x] 日誌游標改用遞增序號，緩衝滿 500 筆後不再錯位卡住；前端日誌節點上限 600（2026.10.29 第二十四階段：`appendLogWithSeq()`、`selectLogsForClient()` 以 `seq` 判斷增量與重置、`trimLogEntries()`）。
- [x] `debug.log` 寫入輪替（1 MiB 上限）且診斷只讀檔案尾端（2026.10.29 第二十五階段：`src/debug-log.js` 的 `appendDebugLog()` / `readDebugLogTail()`）。
- [x] 本機對話持久化限制在 2 MiB 且配額溢出不中斷對話（2026.10.29 第二十六階段：`LOCAL_CHAT_PERSIST_LIMIT`、`buildLocalChatPersistPayload()` 先文字後回填附件、`saveLocalChatSessions()` try/catch）。
- [x] 重啟後不再殘留永久「執行中」的任務（2026.11.12 第二十七階段：`reconcileInterruptedTasks()`、`loadTasks()` 啟動時標為 failed 並補中斷記錄）。
- [x] 冒煙測試改用隔離暫存 AppData，不再讀寫使用者真實設定（2026.11.12 第二十七階段：`scripts/check.js` 以 `mkdtempSync` 建立 profile，等子行程結束後刪除）。
- [x] Browser 分頁快照輪詢不重疊、不亂序、畫面未變不重送（2026.11.12 第二十八階段：`ensureBrowserSession()` 共用開啟 promise、`snapshotHash` / `?since=`、前端 `snapshotInFlight` / `snapshotActionsInFlight` / `snapshotSeq`）。
- [x] DNS timeout／abort 涵蓋解析前，Browser Stop 回收晚建資源，刪除邀請清除 pending timer（2026.11.28 第五十五階段：`safeFetchText()` 以 request-scoped race 涵蓋 DNS 與 `{ all:true }` pinned lookup；Browser session generation 與 Stop／start 序列化；`forgetSession()` 清除邀請計時器；三組回歸與 7 個突變探針全數通過）。
- [x] 遠端狀態輪詢以請求序號拒絕晚回覆寫（2026.11.28 第五十七階段：`remoteStateRequestSeq` 守門游標、profile／sessions 與所有副作用，保留後端重啟後較低 tick 的合法性；`test/app-remote-state-order.test.js` 6 項回歸與 3 個突變探針全數通過）。
- [x] LLM 狀態輪詢以請求序號拒絕晚回，過期 ready／failure 不再改狀態或刪 bootstrap 任務（2026.11.28 第六十二階段：`llmStatusRequestSeq` 守門 success／catch 與所有副作用；`test/app-llm-status-refresh.test.js` 7 項回歸與 5 個突變探針全數通過）。
- [x] 側邊欄推薦、SOP 與 Skill 各自以請求序號拒絕晚回，舊回應不再移除新項目或留下過期錯誤（2026.11.28 第六十三階段：三組獨立 sequence 守門 success／catch、清單／簽章／重繪／splash；`test/app-sidebar-refresh.test.js` 10 項回歸與 10 個突變探針全數通過）。
- [x] 遠端 Chalkboard 追蹤資料依 session 隔離，刪除 session 時回收圖片佇列與計時器（2026.11.28 第六十階段：revision／load token／legacy 與 in-flight message ID 改為 session-scoped；只在最新完整狀態確認 session 消失後清理，斷線但保留的 session 仍有 replay 防線；晚到 Image 在 renderer 前失效；`test/app-remote-chalkboard-lifecycle.test.js` 10 項回歸與 6 個突變探針全數通過）。
- [x] 匯出 fallback 保留完整執行記錄，詳情視窗日誌顏色與語系正確（2026.11.12 第二十九階段：`exportTasks()` 改抓 `/api/todo/export` 並驗證 wrapper、`renderTaskModalBody()` 改用 `l.level`、`task.detail*` / `exps.detail*` i18n 鍵與語系日期）。
- [x] 中斷執行的日誌與進度會落地，復原結果可跨多次重啟保留（2026.11.12 第三十階段：`src/task-run-log.js` append-only JSONL、`appendRunLogRecord()` / `recoverInterruptedRunLog()` / `clearRunLog()`、`loadTasks()` 在有中斷任務時 `saveTasks()`）。
- [x] 任務終端狀態先 checkpoint，存檔成功後才清除復原 sidecar，新任務不得覆寫未保存結果（2026.11.28 第六十九階段：sidecar 新增有效 `outcome`、成功／崩潰最終 log 先落地、最終與啟動存檔失敗保留 sidecar 並記錄可見錯誤、啟動先套用終端狀態再 reconcile、新任務 pre-flush；`test/task-run-log.test.js` 20 項與 8 個突變探針全數通過）。
- [x] 不可讀的復原 sidecar 不再被 reconcile 後覆寫或清除（2026.11.28 第七十階段：啟動與新任務 pre-flush 共用讀取 guard，讀取失敗時保留磁碟／記憶體狀態與 sidecar、記錄全域錯誤並拒絕新任務；`test/task-run-log.test.js` 22 項與 3 個突變探針全數通過）。
- [x] IPv4-mapped IPv6 十六進位寫法不再繞過 SSRF 封鎖（2026.11.29 第七十一階段：IPv6 先 canonicalize、canonical mapped 位址解碼回 IPv4 後重用拒絕範圍，IPv6 改以數值遮罩處理 reserved／ULA／link-local／multicast／documentation；真實 ephemeral loopback 與 DNS-result 回歸確認零 HTTP request，public mapped 仍放行；`test/safe-fetch.test.js` 11 項與 3 個突變探針全數通過，完整 27 檔語法、74 支測試與 server smoke 皆通過）。
- [x] 啟動時淨化 `tasks.json`，壞元素不再讓清單、詳情、執行與聊天永久 500（2026.11.30 第七十四階段：`sanitizeLoadedTasks()` 丟棄非物件、空白 `id`／`title` 與重複 `id` 的元素，非陣列清單重置為空並落地、缺少鍵與健康檔位元組不變、sidecar 不可讀時只淨化記憶體、不 reconcile／存檔／清 sidecar；`test/task-load-sanitize.test.js` 5 項與 6 個突變探針全數通過，完整 28 檔語法、78 支測試與 server smoke 皆通過）。
- [x] 單一壞 SOP 檔不再讓整個 SOP 目錄載入失敗（2026.11.30 第七十五階段：`loadAllSOPs()` 改為逐檔 `try/catch`，`SOP.md` 實際為目錄（`EISDIR`）、鎖定或權限（`EACCES`／`EPERM`）時只跳過該檔並 `console.warn`，健康 SOP 照常載入，推薦、SOP 清單、建立任務、聊天與 CLI 不再整批失敗；缺少整個 SOP 目錄仍維持刻意的硬失敗；`test/sop-loader-resilience.test.js` 4 項與 3 個突變探針全數通過，完整 28 檔語法、79 支測試與 server smoke 皆通過）。
- [x] 單一壞經驗檔不再讓 `/api/exps` 永久失敗（2026.11.30 第七十六階段：`loadExperienceEntries()` 的 `stat` 與讀取兩階段各自逐檔 `try/catch`，`exp-*.md` 實際為目錄（`EISDIR`）、鎖定或權限（`EACCES`／`EPERM`）時只跳過該檔並 `console.warn` + `fileLog`，健康條目照常回傳、`experienceEntriesCache` 保持健康，重複輪詢不再 500；全部壞檔時回空清單；`test/exps-resilience.test.js` 6 項與 3 個突變探針全數通過，完整 28 檔語法、80 支測試與 server smoke 皆通過）。
- [x] 單一壞經驗檔不再清空 `/api/chat` 的經驗建議（2026.11.30 第七十七階段：`loadExperienceContext()` 的逐檔讀取包進 `try/catch`，任一 `exp-*.md` 為目錄（`EISDIR`）、鎖定或權限（`EACCES`／`EPERM`）時只跳過該檔並 `console.warn` + `fileLog`，健康檔案的段落仍注入聊天；只有整個目錄層級失敗才由外層 catch 回 `''`；`test/exps-resilience.test.js` 由 6 增至 10 項、3 個突變探針全數通過，完整 28 檔語法、80 支測試與 server smoke 皆通過）。
- [x] 動態指令任務可正常執行（2026.11.12 第三十階段：`/api/execute/:taskId` 的虛擬 SOP 改為 `steps` + 字串 commands + `uiMessage`，與 `sop-parser` 結構一致）。
- [x] 不良匯入檔整批拒絕且不破壞既有清單，匯入的 running 任務不再永久卡住（2026.11.12 第三十一階段：`validateImportedTasks()`、import 路由套用 `reconcileInterruptedTasks()`、卡片 ▶ 放行 `dynamicCmd`、`tasks.importFailed` 不再寫死 JSON 格式錯誤）。
- [x] 建立任務不再探測全部 SOP，加入／刪除失敗會顯示原因（2026.11.12 第三十二階段：移除 `POST /api/todo` 未被讀取的 `annotateSOPRuntimeState()`、`logTaskFailure()` 單一出口與 `task.addFailed` / `task.deleteFailed` 兩語系鍵）。
- [x] Skill 巢狀 tags／category 與來源分組生效（2026.11.12 第三十三階段：`parseSkillFrontmatter()` 解析 `metadata:` 縮排鍵、`/api/skills` 補 `source`，Skills 側邊欄恢復 18／19 兩群、category 細分與標籤徽章）。
- [x] 任務分類在渲染層本地化、每支內建 SOP 都有雙語 UI preset，讀檔失敗不再靜默（2026.11.12 第三十四階段：`categories` 字典補齊 10 個實際分類值、4 支 SOP 補 `sopUi`、`renderTaskCard()` / `renderTaskModalBody()` 走 `localizeCategory()`、`queueSopTaskById()` 改用 `getLocalizedItem()`、`FileReader.onerror` ×2 與 `img.onerror`）。
- [x] 移除 / 備份 / 還原 / 掃描型 SOP 不再被標示為「安裝」（2026.11.12 第三十五階段：新增 `getDisplayAction()` 與 `actions.run` / `task.addRunTask`，卡片標題、按鈕、徽章、log 與任務 chip 全部改走顯示動詞，送出的 `action` payload 不變）。
- [x] Skills 面板分類標題與來源標籤本地化，字典不再焊死啟動語系（2026.11.12 第三十六階段：`categories` 補 15 個 skill 分類、兩個分組標題走 `localizeCategory()`、`sidebar.skillSourceHermes` / `skillHermesBadgeTitle`、搜尋字串納入分類、`settings.visionHelp` 移除 `currentLocale` 三元運算式）。
- [x] API 錯誤一律回 JSON、寫檔失敗回滾記憶體狀態（2026.11.12 第三十七階段：全域 JSON error middleware 保留 4xx–5xx 原值且不外送 stack、`app.use('/api')` JSON 404 出口、`POST`/`DELETE /api/todo` 寫檔失敗回滾、`fileLog()` best-effort、`POST /api/llm/model` 拒絕非字串 modelName）。
- [x] LLM 設定寫檔失敗可見且回滾（2026.11.12 第三十八階段：`saveConfig()` 不再吞錯誤、`updateProviderSettings()` 七欄位快照回滾、`setCurrentModel()` 回滾、自動選模存檔 best-effort、`POST /api/llm/config` 與 `/api/llm/model` 回 500 JSON、chat `SWITCH_MODEL` 失敗仍回覆原因、前端模型選單補錯誤記錄與 `settings.saveFailed` / `llm.modelSwitchFailed` 雙語鍵）。
- [x] `config.json` 改用 temp-write + rename（2026.11.12 第三十九階段：同目錄 `config.json.<pid>.tmp` → `fsyncSync` → `renameSync`，失敗只清自己 pid 的暫存檔並 rethrow；真實 `SIGKILL` 探針證實修正前 `config.json` 被截斷成 0、修正後逐位元組不變）。
- [x] 遠端 session 身分不被對方覆寫、重複 `sessionId` 不再覆蓋既有連線（2026.11.24 第四十階段：`hello_ack` 只合併 `peer`，`handleHello()` 對已存在的 `sessionId` 回 `hello_reject`；`test/remote-agent.test.js` 補 2 項回歸）。
- [x] 對方提供的 `sessionId` 先驗證型別與長度、`disconnect` 會關閉 socket（2026.11.25 第四十一階段：非字串／超過 128 字元／含控制字元一律 `hello_reject`，空字串由本機產生 id；`remote_disconnect` 後 `socket.end()`；`test/remote-agent.test.js` 再補 2 項回歸）。
- [x] `remote-profile.json` 改用 temp-write + rename（2026.11.25 第四十二階段：同目錄 `remote-profile.json.<pid>.tmp` → `renameSync`，失敗只清自己的暫存檔並 rethrow；`loadRemoteProfile()` 的首次寫入 fallback 不變）。
- [x] 遠端 session 名額只計未結束的連線、terminal session 有上限、`connect()` 有逾時、`hello_cancel` / `hello_timeout` 會關閉 socket（2026.11.25 第四十二階段：`liveSessionCount()`、`MAX_TERMINAL_SESSIONS` + `pruneTerminalSessions()`、`connectTimeoutMs`、`test/remote-agent.test.js` 再補 6 項）。
- [x] 遠端身份儲存與連線邀請回應失敗會顯示原因，不再靜默（2026.11.25 第四十二階段：`remote.profileSaveFailed` / `remote.respondFailed` 雙語鍵、回應失敗時重置 `lastRemoteStateTick` 取回完整狀態、`test/remote-profile-ui-errors.test.js`）。
- [x] 遠端 JSON Lines 收訊改為增量位元組掃描，限制改為逐訊框 16 MiB（2026.11.27 第四十三階段：保留 raw Buffer、只掃描新進位元組、每個訊框解碼一次、換行不計入上限、大訊框完成後釋放多餘容量；`test/remote-frame.test.js` 8 項回歸）。
- [x] 硬體探測可取消且硬體狀態回覆不再重複探測（2026.11.27 第四十五階段：`getSystemHealth({ signal })` 訂閱者隔離、內建外掛將 signal 傳給 `execFile()`、remote queue 與 `/api/chat` 接上取消、`buildLocalHardwareStatusReply()` 沿用既有 context；新增 2 支測試檔並補 6 個突變探針）。
- [x] 原子寫入殘留暫存檔在啟動時保守清理（2026.11.27 第四十六階段：新增 `src/atomic-temp.js`，只刪精確命名且 PID 已確認不存在的 `config.json` / `tasks.json` / `remote-profile.json` 暫存檔，保留 live/current PID、未知狀態、目錄與符號連結；`saveTasks()` 失敗也清掉自身暫存檔；新增 2 支測試檔並擴充任務失敗回歸，6 個突變探針全數被攔下）。
- [x] 匯入任務會驗證每筆 log 條目，詳情渲染容忍既有壞資料（2026.11.27 第四十七階段：`validateImportedTasks()` 拒絕 null／非物件 log 條目並保留舊版字串；`renderTaskModalBody()` 略過 nullish、非陣列不渲染、字串以 info 顯示；新增 pure、HTTP 與前端回歸，2 個突變探針全數被攔下）。
- [ ] 行為測試安全網補齊後，再拆 `server.js` Agent 執行主迴圈與 `app.js` 遠端互動流程。

### 短期
- [ ] SOP 線上商城，動態下載更新
- [ ] 更多 SOPs：防毒掃描、軟體移除

### 中期
- [ ] SOP 線上商城，動態下載更新
- [ ] 任務排程（定時執行）
- [x] Tauri 打包為獨立桌面應用程式 (`build.bat`)

### 長期
- [ ] 多輪語意理解（RAG over sop library）
- [ ] 硬碟壽命預警、主動通知

---

## 6. 2026.03.24 AI Provider 與 SOP 穩定性修正

### 6.1 Provider 模型
- OpenAI-compatible provider 使用 Bearer 認證與 `/chat/completions`。
- Anthropic Claude 使用原生 headers 與 `/v1/messages`。
- Ollama、vLLM、SGLang、LM Studio 等本地引擎預設維持無認證。
- Customer Provider 支援 API Key 與 OAuth 2.0 Client Credentials。

### 6.2 Runtime 規則
- 任務完成時，必須在 AI 對話區回報 `success`、`failed`、`skipped`。
- Runtime 必須依 `id` 去重 SOP，並優先採用正式檔名，不使用 `Copy` 類副本。
- 內建 SOP、skill、plugin 在內容變更時，需同步至 `%APPDATA%\visual-agent\`。

### 6.3 執行器契約
- `Check` 回傳 `true` 表示可跳過；即使同時有提示文字，執行器仍需辨識布林值。
- `Verify` 在 PowerShell 非零結束碼或 stdout 明確為 `false` 時，必須判定失敗。
- PowerShell 啟動包裝不可使用可能對 `nul` 或裝置處理失敗的 shell 寫法。

### 6.4 SOP 撰寫規則
- 不可在 `Get-Command` 後直接用 `Test-Path "command-name"`，應先解析執行檔實際路徑。
- `Check` 應為無副作用。
- `Verify` 應回傳明確成功或失敗訊號；硬失敗時優先使用 `throw`。
- 依賴本地服務的安裝流程，除了驗證執行檔，也需驗證服務可用性。

### 6.5 工作日誌與版本同步
- 工作日誌僅在畫面已停留底部時才自動捲動。
- 進度型日誌輸出應合併為單列更新。
- 狀態列版本需由 runtime metadata 自 `package.json` 取得，不可寫死在 HTML。

## 6.6 2026.03.24 EXE 啟動與匯出行為

- Tauri 不可因同步啟動 sidecar 而阻塞初始視窗渲染。
- Splash 文案必須在 `app.js` 載入完成前即可顯示。
- 首次執行文案：`首次執行本程式，正設定環境中，請稍候...`
- 後續執行文案：`啟動後端伺服器中，請稍候...`
- 在封裝 EXE 模式下，任務匯出應優先使用原生另存新檔流程，而非瀏覽器下載語意。
- 原生流程失敗時的瀏覽器 fallback 必須向 `GET /api/todo/export` 取得完整任務（含 `logs`），並保留 `{ exportedAt, agentVersion, tasks }` 結構；不得改用前端清單資料，否則匯出檔會遺失執行記錄。

## 6.7 2026.03.24 硬體上下文與語系 SOP 拆分

- AI 硬體上下文必須包含 CPU、GPU、RAM、磁碟健康與磁碟剩餘空間。
- 在 NVIDIA 系統上，runtime 應優先使用 `nvidia-smi` 的結構化資訊，而不是只依 GPU 名稱做摘要。
- 語言包 SOP 必須依 locale 拆分：`en-US`、`zh-TW`、`zh-CN`、`ja-JP`。
- 語系 SOP 必須 append 到 `Get-WinUserLanguageList`，不可覆蓋既有使用者語言清單。
- 語言安裝遇到 access denied 時，必須在 install 階段直接 fail，不可只在 verify 階段暴露錯誤。

## 6.8 2026.03.24 共用 UAC 提權規則

- 執行器必須提供共用的 elevated runner，供所有需要管理員權限的 SOP 重用。
- 當 SOP 的權限需求標記為 `Administrator`、`Admin` 或 `UAC` 時，install 階段應自動以 `RunAs` 方式提權。
- 使用者取消 UAC 時，runtime 必須回報失敗，不可進入自動重試。
- 語系 SOP 的安裝偵測不可假設 `Get-InstalledLanguage` 一定存在 `LanguageId` 欄位，需容忍欄位差異。

## 6.9 2026.03.25 知識庫視覺進化、視窗持久化與硬體感知強固

- **經驗庫視覺微調**：
  - 卡片密度更高，摘要預設限制顯示 3 行，滑鼠懸停 (Hover) 時自動展開完整內容。
  - 新增「⬇ 匯出」按鈕，支援將所有累積的經驗一次匯出為單一 Markdown 文件。
  - 卡片左側加入深紫色狀態條，區分不同 SOP 的執行記錄。
- **Ollama 非提權安裝**：修正 Ollama 安裝 SOP，改為預設不觸發 UAC，依賴 winget 本身的 user mode 安裝。
- **模型資訊修正**：將 Qwen3.5 全面更新為 4B 版本，下載容量描述修正為 2.6GB。
- **視窗持久化**：導入 `tauri-plugin-window-state`，自動記憶上次視窗大小與位置。預設首次啟動以最大化 (maximized) 呈現。
- **硬體感知強固**：
  - `hardware-info.js` 優先採用 `nvidia-smi` 數據。
  - 加入 PowerShell 計數器 fallback 機制，避免 `Get-Counter` 在權限不足或 Tauri 環境下崩潰導致顯示失效。

## 6.10 2026.03.25 Tauri EXE 封裝體驗與指令除錯

- **硬體偵測引號跳脫**：修正了 Tauri 打包環境下 PowerShell 指令字串因雙引號干擾 (`"DriveType=3"`) 導致的執行錯誤，確保磁碟狀態與 GPU 負載能正常回傳。
- **原生匯出圖片 API**：新增 `/api/chalkboard/export-file` 端點，以 PowerShell 呼叫 `SaveFileDialog` 來實作「另存新檔」，徹底解決 Tauri EXE 中無法透過 Data URI 與虛擬連結下載圖片的限制。

## 6.11 2026.03.26 國際化完善與經驗庫卡片排序修正

- **AI Engine Settings Dialog 國際化**：修正 dialog 中的硬編碼中文標籤，改為根據 `currentLocale` 動態翻譯，確保英文模式下完全無中文殘留。
- **AI Chat System Prompt 語系感知**：確認後端 `/api/chat` 會接收前端傳遞的 `locale` 參數，並傳遞給 `buildFullSystemPrompt()`，使 AI 在英文模式下回覆英文。
- **經驗庫卡片倒序**：修正 `renderExps()` 函數，現在卡片會按 `updatedAt` 時間戳倒序排列，最新的經驗記錄會顯示在最前面。
- **經驗庫時間格式國際化**：經驗庫卡片中的時間戳現在會根據 `currentLocale` 自動切換為 `en-US` 或 `zh-TW` 格式。
- **經驗庫空狀態文案國際化**：「找不到符合條件的經驗」與「尚未累積安裝經驗」改為根據 locale 翻譯。

### Chalkboard 工具 i18n
- **工具按鈕翻譯**：粉筆顏色（白、紅、黃、綠、藍）、筆刷大小（細、中、粗）、形狀工具（選取、直線、矩形、圓形、文字）、編輯操作（複製、剪下、貼上、清空、Undo）、上傳圖片、存成圖片
- **文字工具 Modal 翻譯**：標題、所有標籤、佔位符、幫助文本、按鈕
- **文字工具選項翻譯**：字型風格（粉筆手寫、板書感、清晰無襯線、經典襯線、等寬打字）、對齊方式（靠左、置中、靠右）
- 所有翻譯根據 `currentLocale` 動態更新，支援中英無縫切換

### 座標系統修復
- **簡化 `getChalkInputRect()`**：直接使用 canvas 的 `getBoundingClientRect()`，移除複雜的邊框計算
- **修復選擇工具偏移**：選擇框座標計算現在正確對應 canvas 內容區域
- **修復文字工具偏移**：文字框和 8 點控制點現在位置準確，落稿不再有偏移

### 中文字寬度補償
- **`measureChalkTextWidth()` 修復**：為中文字添加 5% 的寬度補償，使用正則表達式 `/[\u4e00-\u9fff]/` 檢測
- **`createTextPreviewCanvas()` 修復**：在計算對齊位置時也考慮中文字的補償係數
- **結果**：中文字落稿時不再出現偏移現象，英文字不受影響

## 6.12 2026.03.28 國際化修補

### 深度國際化修補
- **Provider 幫助文案**：修正 `PROVIDER_HELP` 在切換語系時未動態覆蓋的問題，支援英文與中文提示。
- **測試模型邏輯 i18n**：`btnTestProviderSettings` 與系統提示 (`alert`, `addUILog`) 實作語系判定，在英文模式下精確顯示 `Testing...`、`Test successful`。
- **架構潔淨化**：移除冗餘的 `*.i18n.js` 與 `*_test.txt` 測試檔案，統一收斂到原生代碼層級。

### 頂部菜單進化
- **File Menu 實作**：在標題列 `檔案` 展開支援 absolute 排版的下拉選單，包含 `匯入任務清單`、`匯出任務清單`、`Refresh畫面`、`Exit`，完整取代舊有的散落按鈕。

## 6.13 2026.03.29 Chalkboard Resize Chalkboard 縮放修補

- **Resize 觸發時機**：sidebar、chat 與 log panel 三個 resizer 的 setSize callback，確認目前在 chalkboard 分頁時呼叫 `resizeChalkboardCanvas()`，確保畫布大小與視窗同步。
- **pendingTextRect 座標修正**：`resizeChalkboardCanvas()` 在改變新畫布寬高前儲存 `cssWidth / cssHeight`，於 resize 後重新計算縮放比例，更新 `pendingTextRect` 的 `left / top / width / height`，以呼叫 `syncPendingTextBox()`。確保縮放視窗時，尚未確定的文字框與 8 個控制點會跟隨著 canvas 縮放，不會跑位。

## 7. 遠端實體與通訊 (Remote Agent & Communication)
### 7.1 協定與連接埠
- **TCP 19168**：用於遠端 AI 與遠端使用者的點對點連線。
- **通訊協定**：自訂 JSON Line Protocol (hello, chat_message, screen_share, disconnect)。

### 7.2 身份與連線授權
- 連線建立前，需透過 Popup 要求使用者同意或拒絕 (Connection rejected by remote user)。
- 自動獲取本機 Machine Name, Username, Local IP 進行身份廣播與 Prompt 注入。
- `hello_ack` 只代表對方接受連線，只能更新 `peer`（對方）身分；`acceptedBy` 屬於對方的資料，不得合併進本機 `local`，否則 AI 交接文字會把本機 AI 講成對方機器。
- 已存在的 `sessionId` 再次送出 `hello` 必須回 `hello_reject` 並結束該 socket，不得覆蓋既有 session；否則使用中的對話與歷史會被清空，舊 socket 的後續封包也會被解讀成新 session。
- 對方提供的 `sessionId` 必須是 1–128 字元的字串且不含控制字元；非字串（JSON number / object）不得直接當成 session key，否則會產生路由字串無法定址、UI 也無法同意或刪除的 session。空字串視為未提供，由本機產生 id。
- 收到對方的 `disconnect` 時，本機在標記 `disconnected` 後必須結束該 socket，不得只改狀態而讓半開連線一直存活。
- **遠端訊息欄位必須在協定邊界正規化**：`chat_message` / `screen_share` / `system_message` / `chalkboard_state` 的 `id`、`senderType`、`senderLabel`、`text`、`imageDataUrl`、`caption`、`target`、`locale`、`createdAt` 只接受字串；缺漏或錯誤型別回退為空字串或既定預設，`width` / `height` / `revision` 以 `Number()` 正規化。存入 session 與傳給 `onMessage` 的必須是正規化後的值。本機送出端沿用同一不變式；前端渲染仍須對壞資料容錯，不得假設協定永遠合法。
- **遠端訊息歷史必須有位元組預算**：`appendSessionMessage()` 對 incoming / outgoing 訊息累加所有頂層字串欄位的 UTF-8 位元組，並在超過 120 筆或 32 MiB 時從最舊訊息淘汰；詳見 §7.4。畫面分享的 base64 歷史不得只靠訊息筆數限制而無上限留在記憶體。

### 7.3 會話管理與代理 (Session & Model Proxy)
- **多對話 (Multi-session)**：支援本機與遠端對話歷史分頁，以及獨立的 Pending (Thinking) 列。
- **Model Sharing**：A 端同意接受 B 端分享之模型後，A 端 UI 將改用 B 端 API (利用 Session Token 驗證)。
- **@mention 機制**：透過 `@` 啟動對象名單，點名遠端 AI 即可讓遠端模型介入回答。

### 7.4 連線生命週期與資源上限 (Connection Lifecycle & Limits)
- **名額只算未結束的連線**：`MAX_SESSIONS`（32）只計 `pending_approval` / `active` 的 session。已 `disconnected` 或被 `rejected` 的 session 不得占用名額，否則對方反覆重試就能把合法連線擠掉。
- **terminal session 需有獨立上限**：`disconnected` / `rejected` 的 session 另由 `MAX_TERMINAL_SESSIONS`（32）封頂，每次 `handleHello()` 先以 `lastEventAt` 最舊者淘汰（`pruneTerminalSessions()`），確保 `sessions` Map 不會無限成長，同時保留最近斷線的紀錄供 UI 顯示。
- **`disconnect`、`hello_cancel`、`hello_timeout` 都必須結束 socket**：只改 session 狀態、不關閉連線會讓半開的 TCP 一直存活（自製用戶端或卡住的 peer 不會自己 FIN）。關閉後 `close` 事件因狀態已非 `active` 不會重複標記。
- **刪除 session 必須清除邀請計時器**：`forgetSession()` 刪除 pending invitation 時，必須先以 `clearPendingTimeout()` 清除 `pendingTimer` 與 `pendingExpiresAt`，再 destroy socket 並刪除 session；不得留下已無法觸達、仍持有 callback 與 event-loop handle 的逾時 timer。
- **發起端必須有連線逾時**：`connect()` 預設 10 秒（建構子 `connectTimeoutMs` 可注入）未完成 `connect` 即 destroy socket 並 reject，避免 UI 卡在「連線中」且測試無法結束。
- **失敗必須回報且不得假裝成功**：`POST /api/remote/profile` 與 `POST /api/remote/session/:id/respond` 失敗時，前端要寫出錯誤日誌（`remote.profileSaveFailed` / `remote.respondFailed`）。回應邀請失敗後必須把 `lastRemoteStateTick` 歸零再抓一次完整狀態：仍有效的邀請會重新彈出，已逾時的邀請由 `renderRemotePopup()` 收起視窗。不得在失敗時直接關閉邀請視窗。
- **JSON Lines 必須保留 raw Buffer 並增量掃描**：socket 不得用 `setEncoding('utf8')` 提前解碼；每個 `data` 事件只掃描新進位元組的 LF（`0x0a`），未完成訊框以可擴充 Buffer 累積，完整訊框才轉為 UTF-8 字串並 `JSON.parse()`。不得對整條未完成訊框反覆 `Buffer.byteLength()` 或 `split()`；跨封包 split 的 UTF-8 字元必須能正確重組。
- **16 MiB 上限是逐訊框且不含換行**：單一訊框（LF 前）最多 16 MiB；超過即回報 `Remote frame exceeded the 16 MiB limit.`、釋放緩衝並 destroy socket。一個 `data` 事件含多筆小訊框時不得因 aggregate 超過 16 MiB 而拒絕。剛好 16 MiB 必須接受，多 1 byte 必須拒絕；CRLF 的 CR 屬訊框內容但可由 `trim()` 去除。壞 JSON 只回報 `Remote payload parse failed`，不得中斷後續訊框。訊框完成或 socket close 時要縮回／釋放多餘緩衝容量。
- **session 訊息歷史同時受數量與位元組上限約束**：每個 session 最多保留 120 則訊息，且所有保留訊息頂層字串欄位的 UTF-8 位元組總和不得超過 32 MiB（`MAX_SESSION_MESSAGE_BYTES`）。 incoming 與 outgoing 都必須經過同一個 `appendSessionMessage()`；新增後超出任一上限時，從最舊訊息開始淘汰，直到兩項限制都滿足。`messageBytes` 必須隨新增與淘汰精確增減，不能只限制單張圖片或只依賴 120 筆數量上限。
- **連線生命週期必須貫穿硬體探測**：remote AI 的 190 秒逾時或 session 斷線會 abort 共用探測中屬於該請求的訂閱；若仍有 UI 或其他訂閱者，底層探測必須繼續。取消後不得再啟動硬體 fallback 或把取消記成一般外掛錯誤。

## 8. 2026.04.10 已修復問題 (Runtime Fixes)

### 8.1 Tauri EXE GPU/HDD 偵測
- `plugins/hardware-info.js` 改為以 PowerShell `EncodedCommand` 執行，避免封裝環境下引號/編碼導致的指令失敗。
- 磁碟偵測新增 fallback：`Get-PhysicalDisk` 失敗時改讀 `Win32_DiskDrive`，確保 HDD/SSD 資訊能回傳。
- `plugins/temperature-monitor.js` 改用 `execFile` 執行 `nvidia-smi.exe`，並加入 NVSMI 絕對路徑 fallback。

### 8.2 nvidia-smi 亂碼訊息
- 錯誤訊息改為以錯誤碼摘要（如 `ENOENT`），不直接吐出本地碼頁原文，避免中文亂碼污染 log。

### 8.3 Chalkboard 8 點框與落稿座標
- `getChalkPoint()` 將座標正規化後 clamp 到 0~1，修正邊界滑動造成的座標漂移。
- `drawPlacedText()` 改為以 8 點框尺寸直接落稿，不再額外擴張到 base size，確保「游標位置 / 8 點框 / 最終落稿」一致。

### 8.4 本機聊天分頁化 (Local Chat Tabs)
- 本機聊天由單一入口改為多對話 tab 管理，保留遠端聊天 tab。
- 新增本機對話 tab 後可個別關閉（`x`），並保留至少一個本機對話以避免空狀態。
- `新增對話` 按鈕移至輸入工具列，位於「清除對話」左側，符合高頻操作路徑。

### 8.5 Chalkboard Resize 重繪與座標重算
- resize 後需同步重算 `pendingTextRect`、`selectionRect` 與互動點位（`dragStart` / `hoverPoint` / `dragPresetEnd`）。
- resize 觸發時重建 pending 文字 preview canvas，避免字體被快照縮放造成糊化。
- 規範：落稿座標應以當前框體與當前畫布尺度為唯一來源，不可混用舊快照像素比例。

### 8.6 Chalkboard 8 點框縮放與游標對齊
- 文字框 8 點控制點在左右縮放時，邊界計算改為使用當前游標絕對位置（而非舊版位移累加），確保控制邊與游標貼齊。
- 若縮放進行中遇到畫布 resize，必須同步更新 `textManipulation` 內的 `originPoint`、`originRect`、`anchorLeft/Top/Right/Bottom`，避免框體偏移。
- 文字預覽在縮放過程中必須依 `pendingTextRect` 內部可用區域動態重算 `fontSize` 與 `lineHeight`，確保框體、預覽與最終落稿一致。

### 8.7 Desktop Agent 工作流（SOP Beyond Install/Uninstall）
- Runtime 必須支援「檢查環境 → 補足依賴 → 擷取資料 → 實際操作 → 回報結果」的多步代理流程。
- 新增財報工作流規格：
  - 觸發條件：使用者要求更新 `*.xlsx` 財報內容（例如 NVIDIA）。
  - 先檢查試算表工具（Excel/LibreOffice/WPS）。
  - 若無工具：引導使用者在「安裝 Office SOP」與「Google Sheets web」間做選擇。
  - 若有 Excel：允許透過 COM 自動寫入工作表。
  - 財報資料來源需附上可追溯網址（目前為 SEC API）。
- 新增遊戲研究工作流規格：
  - 觸發條件：攻略/教學/影片搜尋需求。
  - 輸出格式需為 Markdown，並附 `Chalkboard 摘要草稿` 便於視覺呈現。
- 協議擴充：
  - `[ACTION:OPEN_FILE file_path="..."]`
  - `[ACTION:OPEN_URL url="..."]`

### 8.8 Browser Use / Computer Use 架構分級
- **Level-1 內宇宙（Browser Use）**：
  - API：`POST /api/agent/browser-use`
  - 模式：`open`、`search`、`fetch_title`
  - 用途：Web 搜尋、頁面導覽、內容擷取。
- **Level-2 外宇宙（Computer Use）**：
  - API：`POST /api/agent/computer-use`
  - 模式：`open_file`、`open_url`、`install_sop`
  - 用途：本機 App 操作、檔案開啟、SOP 任務調度。
- **能力回報（不強制門檻）**：
  - API：`GET /api/agent/capability` 回報 `hasVision` / `isTopTier` / `canUseAdvancedAgent`。
  - 現行行為（2026.04.10 起）：`browser-use` / `computer-use` **不依模型能力強制阻擋**，任何模型皆可呼叫；`computer-use` 預設 `vmSafeByDefault`（VM 優先）。
  - 若日後要恢復門檻：在 `runBrowserUseOperation` / `runComputerUseOperation` 開頭檢查 `canUseAdvancedAgent` 並回 `501`。

### 8.9 財報 xlsx 自動寫入能力
- 寫入引擎採多策略 fallback：
  1. Excel COM
  2. WPS COM
  3. OpenXML 直接寫入 `xl/worksheets/sheet1.xml`
- 規範：寫入結果需回報方法（method）與來源連結（source URL）。

### 8.10 Chalkboard Agent Draft API
- API：`POST /api/chalkboard/draft`
- 輸入：`title`、`bullets[]`
- 輸出：標準化 draft（含 timestamp）
- 前端行為：收到 `chalkboardDraft` 後可直接渲染到 Chalkboard，不需人工重打。
- 渲染規範：AI 寫入前必須先清板，並以粉筆字重畫；需根據包行後實際行數計算 Y 位移，避免文字重疊。
- 非同步生命週期：本機 draft 共用聊天 Stop signal；遠端 draft 綁定發起時 session，切換或斷線後不得開板。generation 與 signal 必須貫穿 API await、RAF 和 canvas readiness retry。
- 畫布優先序：Clear、換頁、有效 Undo／Redo、直接編輯與已套用的遠端圖片會作廢較早 draft；draft renderer 自己的分頁使用 `preserveAgentDraft`，避免中斷自身續頁。最後實際套用的畫布變更獲勝。

### 8.11 內宇宙 / 外宇宙行為約束
- 內宇宙（Browser Use）：
  - 目標：資源取得與瀏覽器內編輯。
  - 優先用於搜尋、導覽、讀取、頁面內容處理。
- 外宇宙（Computer Use）：
  - 目標：桌面與 App 層級操作。
  - 預設先準備 VM sandbox（例如 VirtualBox）再執行任務，以降低對主機環境干擾。
  - 只有必要時才允許直接對主機進行操作。

### 8.12 Skills / SOP Context 載入策略
- 預設不得將全部 Skills/SOP 全量放入 system prompt。
- Runtime 需依使用者當前請求進行相關性匹配，僅注入少量關鍵 Skill/SOP 摘要（on-demand context）。
- 內建文件主要為英文，中文請求可在檢索 query 上套用固定、有界的意圖別名（例如「印表機」→ `printer print`、「備份還原」→ `backup restore recovery`）；不得改寫使用者原文或文件。`tokenizeForMatch()` 維持原本 token 規則，別名只供 `buildOnDemandSkillAndSopContext()` 檢索：完整原始 token 集合用於排除重複，最多新增 4 個別名 token，總 query 仍上限 16 token，且最多注入 4 支 Skill 與 5 支 SOP。英文或未命中別名規則的請求必須維持原行為。
- 若無匹配 Skill/SOP：
  - 優先使用 Browser Use 進行可信來源查詢；
  - 或回傳可執行的手動指引與下一步建議。

### 8.13 Browser Runtime 依賴與動態載入
- Browser tab 與 Browser Use 預設使用 Playwright Chromium session。
- Chromium 不再打包進 MSI / EXE，改由 UI 一鍵引導執行 `install-playwright-chromium` SOP 按需事後補裝。
- 若 Chromium 尚未就緒，UI 將隱藏 Browser 分頁。
- 安裝條件與完成偵測不再僅檢查資料夾，必須精確驗證實際的 `chrome-headless-shell.exe` 或 `chrome.exe` 執行檔是否存在，並由 `/api/meta` 回報 `browserExecutable`。
- 一旦安裝完成，無需重啟程式，Browser 分頁即會自動顯示。
- Stop 會作廢正在開啟的 session 世代，並等待 launch／context／page 建立完成後關閉晚建資源；清理期間的新 start 必須等待並建立新 session，不可與舊 Stop 互相污染。

### 8.14 Planner -> Builder -> Learn 工作流
- **Planner (規劃)**: AI 在處理任何複雜需求前，會優先返回規劃（Planner）回應，向使用者總結意圖並提出後續執行的步驟。
- **Builder (執行)**: 在獲得使用者的明確批准（Consent-First）後，系統才會調用對應的 SOP、Browser Use 或 Computer Use 進入執行階段。
- **Learn (學習)**: 任務執行結束後，系統會記錄成功的途徑與遇到的錯誤，並撰寫簡短的 Exp（經驗日誌）保存為知識庫。當模式趨近穩定，則能昇華並封裝成新的 SKILL 或 SOP 永久留存。
- **On-demand Context (按需載入)**: 確保所有 Skills、SOPs 與 Exp 僅在被情境命中時才動態載入至 System Prompt 內，減少資源消耗與干擾。

## 9. 2026.05.05 遠端協作與版本同步

### 9.1 版本
- Runtime 版本號更新為 `2026.05.05`，來源仍以 `package.json` 維持單一真相。

### 9.2 遠端模型共享資訊
- `2026.05.05` 曾要求 `model_share_request` 攜帶 `modelInfo` 並在確認視窗顯示模型資訊。
- 此功能已於 `2026.05.06` 移除；保留舊協定欄位僅作相容，不再提供 UI 入口或模型接管。

### 9.3 Chalkboard 協作同步
- 遠端會話新增 `chalkboard_state` 訊息，用於傳送目前 Chalkboard 快照。
- 任一方使用者或 AI 改寫 Chalkboard 後，另一方必須能看到同步結果。
- 同步需採 idle debounce：Chalkboard有繪製、拖曳、文字框、圖片放置等互動時暫停傳送與套用，互動停止約 1 秒後才同步最新畫面。
- 遠端連線建立後，中間區域應自動切到 Chalkboard tab。

### 9.4 遠端 AI 思考狀態
- 遠端協定新增 `ai_status` 訊息，狀態值為 `thinking` 或 `idle`。
- 本地 AI 推理時 UI 顯示 `本地 AI: 思考中`；遠端 AI 推理時 UI 顯示 `遠端 AI: 思考中`。
- 推理完成、失敗或中斷時狀態必須回到 `待命`。

## 10. 2026.05.06 遠端協作簡化與對話邊界

### 10.1 版本
- Runtime 版本號更新為 `2026.05.06`。

### 10.2 畫面傳送語意
- UI 文案使用「傳送畫面」而非「分享畫面」，明確表示這是單張畫面擷取，不是 live stream。
- 呼叫系統畫面擷取前，應先顯示本 App 自訂提醒：對方將能查看你分享的畫面內容，請勿分享機敏資訊。

### 10.3 移除模型共享入口
- UI 不再提供「分享模型」按鈕與模型分享確認流程。
- 本機一般聊天不再透過 `preferRemoteModel` 自動改走遠端模型代理。
- `/api/remote/session/:sessionId/model-share/*` 與 `/api/remote/model-proxy/chat` 停用並回傳 `410 Gone`。
- 遠端連線後，雙方仍可透過遠端聊天室直接呼叫本地 AI 與遠端 AI 分工。

### 10.4 Double Agent Mode 分工
- 遠端聊天室未指定對象時，流程預設為：本地 AI 先成功產生輔助筆記，再交由遠端 AI 彙整並回覆人類。本地 AI 失敗或取消時不得啟動遠端補充。
- 若使用者明確指定 `@本地 AI` 或 `@遠端 AI`，則只呼叫指定 AI。
- AI 對 AI 訊息應視為隊友筆記，遠端 AI 負責產出最終回覆，不應互相爭辯或重複搶答。
- 前端必須以單一 request lifecycle 串接 local answer、remote profile／state refresh 與 `mode:'user', target:'remote-ai'` follow-up；follow-up 只有在前者都成功且 shared `AbortSignal` 未中止時才可送出。
- request 開始時固定 remote session ID 與 locale，避免等待期間切換 session 或語系造成誤送。follow-up 的網路錯誤與 `{ success:false }` API refusal 都必須可見；取消後不得再顯示晚到失敗。
- Stop 可阻止尚未送出或仍在 HTTP in-flight 的 follow-up。目前協定沒有撤回機制，不得宣稱能取消 peer 已接受並開始處理的工作。

## 11. 2026.05.13 遠端協作與工具列規格

### 11.1 版本
- Runtime 版本號更新為 `2026.05.13`。

### 11.2 Chalkboard 分工
- AI 應主動將計畫、比較、查詢摘要與多步驟結果寫入 Chalkboard。
- 本地 AI 使用 `position: left`；遠端 AI 使用 `position: right`；遠端協作時預設 `clear:false`。

### 11.3 遠端硬體查詢
- 遠端聊天室中若使用者詢問「自己 / 本機」硬體、磁碟或 free space，需由本地 AI 回答。
- 回覆必須明確標示 PC name，避免把對方電腦資訊誤當本機資訊。

### 11.4 Chat UI
- 本機工具列順序為：新增對話、附上 Chalkboard、清除對話；麥克風位於送出鈕上方。
- 本機對話 tab 為 chip 樣式，右上角可關閉。
- 遠端連線設定為可收合抽屜；遠端工具列提供新增對話、附上檔案、掛電話中斷。

## 12. 2026.05.20 版本與遠端驗收補強

### 12.1 版本
- Runtime 版本號更新為 `2026.05.20`。
- 狀態列與 `/api/meta` 顯示版本仍以 `package.json` 為單一真相來源。

### 12.2 Remote 驗收基準
- 遠端協作調整後，至少需固定驗證三條流程：`SUGGEST`、`INSTALL_SOP`、`Double Agent Mode（本地先回、遠端後補）`。
- 驗收時應確認 UI log 能看見 directive receipt、task reuse / start、以及 remote follow-up 的成功或失敗訊息。

### 12.3 重複指令抑制
- 若遠端 AI 在短時間內重複送出相同 directive，前端應略過重跑並留下 `Skipped duplicate remote directive` 診斷訊息。
- directive receipt log 應包含 `msg:<id>`，方便對照遠端訊息是否重送。
- 遠端身份欄位只在使用者修改後才啟用儲存，不得被 polling 立即還原。

## 13. 2026.05.21 Remote 協作穩定性規格

### 13.1 版本
- Runtime 版本號更新為 `2026.05.21`。
- 狀態列與 `/api/meta` 顯示版本仍以 `package.json` 為單一真相來源。

### 13.2 AI Timeout 與 Queue
- LLM chat request 必須有明確 timeout，目前規格為 3 分鐘。
- Remote AI per-session queue 不得因單一回覆長時間卡住而永久阻塞；目前外層上限為 190 秒，逾時必須取消在途 LLM、釋放 queue 並產生可見錯誤訊息。
- Remote queue 必須將 `AbortSignal` 轉發給 LLM 與硬體探測；斷線或 session 變為非 active 時，active 與 queued 工作都不得繼續，晚回結果也不得送出。內部 tail 不得產生未處理拒絕；完整取消契約見 §2.5。
- 過期項目的結算可能遞迴啟動下一項，因此外層 drain 必須立即退出；不得同時啟動兩項後繼工作、遺漏取消或提前回報 idle。
- 硬體狀態問題會先取得一次可取消的本機 health context；Remote AI 與 local-AI remote chat 都必須沿用該 context 組回覆，不得再呼叫一次 `getSystemHealth()`。
- 遠端聊天要求本機 AI 回覆時，前端 Stop 必須同時取消伺服器端工作：HTTP request abort 或 response 在完成前關閉都要中止同一個 request-scoped `AbortSignal`，並把該訊號傳給硬體探測與 LLM。
- 本機 AI 在硬體探測後、LLM 完成後與送出 remote message 前都必須檢查取消；provider 即使忽略訊號而晚到，也不得送出 AI 回覆或後續 peer-AI continuation。取消時 AI 狀態仍須恢復 `idle`，但不得再嘗試向已斷線客戶端回 HTTP 錯誤。
- 本契約只涵蓋遠端聊天內由本機 HTTP 請求執行的 local-AI 工作；獨立 Remote AI queue 的取消契約仍以 §2.5 為準。

### 13.3 Remote Chat 視覺區分
- Remote User、Remote AI、remote system message 的 bubble 底色必須與本機聊天不同。
- Remote chat 仍需保留 sender label，讓使用者能辨識是哪一台電腦 / 哪個 Windows 使用者。

### 13.4 硬體查詢歸屬
- 在 remote 模式下，磁碟容量、RAM、CPU、GPU 等硬體問題，若未明確指定「對方 / 遠端 / remote / peer」，預設由 Local AI 回答。
- 若使用者明確指定對方電腦，才可交給 Remote AI 查詢或回答對方機器資訊。

### 13.5 Chalkboard 同步與歷史
- Remote session 首次進入 active 後，若本機 Chalkboard 已有使用者內容，必須主動送出一次目前 snapshot。
- 接收遠端 Chalkboard snapshot 時不得清空 redo stack，避免 undo 後同步造成使用者無法 redo 檢視歷史內容。

## 14. 2026.05.28 Browser Use 即時查詢規格

### 14.1 版本
- Runtime 版本號更新為 `2026.05.28`。
- 狀態列與 `/api/meta` 顯示版本仍以 `package.json` 為單一真相來源。

### 14.2 工具邊界
- Browser Use 是網路資源取得與瀏覽器內導覽工具。
- Computer Use 是桌面、App、檔案、SOP 等本機操作工具，不得作為一般網路搜尋工具。

### 14.3 即時資訊策略
- 天氣、物價、新聞、股價、匯率、最新版本、店家與行程等即時資訊，AI 必須優先使用 Browser Use。
- AI 不得只回「找不到」或要求使用者手動搜尋；若本地知識不足，應先用 Browser Use 取得可信來源與連結。
- Browser Use `search` 模式若 server-side HTML fetch 失敗或解析不到結果，必須 fallback 到 Playwright Chromium 真瀏覽器搜尋並解析 DOM。

### 11.5 Skills 與 Action
- Sidebar 必須提供 Skills 清單，來源為 `skills/<slug>/SKILL.md`。
- Skills 清單必須依 `source` 分成「Visual Agent」與「From Hermes Agent」兩群並各自計數；Hermes 卡片需顯示來源徽章。群內依 `category` 細分，卡片顯示最多 4 個 tags；搜尋必須涵蓋 name、slug、description 與 tags。
- Action parser 必須支援 `[ACTION:...]` 與 `Action=Computer_Use...`。
- Browser Use / Computer Use 執行後必須回傳可見摘要。

### 10.5 斷線提示
- 遠端 session 進入 `disconnected` 時，本地聊天窗需顯示「對方已斷線」。

### 10.6 一般對話
- System prompt 必須允許一般聊天、知識問答、創作與非系統操作話題。
- 只有使用者明確談到電腦問題、軟體、安裝、維護、自動化或本 App 功能時，才引導到 SOP / 安裝 / Agent 工作流。

## 15. 2026.06.03 Observe-after-Act 與建議按鈕規格

### 15.1 版本
- Runtime 版本號更新為 `2026.06.03`。
- 狀態列與 `/api/meta` 顯示版本仍以 `package.json` 為單一真相來源。

### 15.2 日期上下文
- `/api/chat` 每輪必須注入 runtime date context，包含今天、明天與時區。
- AI 回答今天、明天、昨天、最新、天氣、新聞、物價等相對時間問題時，必須使用 runtime date context，不得自行猜測舊日期。

### 15.2.1 Interim Plan（已移除）
- 2026.07.16 起**移除**送出查詢後先插入「我先給你一個處理計畫…」的固定計畫泡泡，避免查詢前冗長廢話。
- 長任務進度改由 thinking bubble + `GET /api/agent-status/:runId`（planning/searching/extracting/summarizing/done）顯示。
- Interim plan 若恢復，仍須：只作 UI 進度提示，不寫入 local chat history，不取代正式 AI 回答。

### 15.3 即時資訊與 Browser Use fallback
- 天氣、物價、新聞、匯率、股價與最新資訊若模型未輸出 Browser Use action，後端必須自動補 current-info search。
- Browser Use runtime 或 Playwright Chromium 未安裝時，系統必須提示使用者安裝，並真的加入或沿用 `install_playwright_chromium` 工作清單任務。
- 使用者接著輸入「執行 / 開始 / 安裝 / run / start / execute」時，若有 pending 的 `install_playwright_chromium` 任務，後端必須保底回傳 `executeTaskId` 啟動該任務，不得讓 LLM 空轉等待。
- Browser Use runtime 未就緒時仍應盡量用文字/連結搜尋結果 fallback。
- 工具結果回來後必須進入 Observe-after-Act，直接整理最後答案，不得停在「資料取得後回報」。

### 15.4 Chalkboard 主動摘要
- 計畫、比較、查詢摘要、天氣/物價/新聞或偏長回答，若模型沒有輸出 `##CHALKBOARD##`，前端必須自動產生簡短 Chalkboard draft。
- Remote collaboration 下仍須遵守 local left / remote right 與 lane overwrite protection，避免互相覆蓋。

### 15.5 Suggestion Buttons
- LLM 產生的 suggestion buttons 預設停用。
- 系統不得在一般問答、天氣、新聞、物價等場景顯示與問題無關的安裝或 SOP 建議按鈕。

### 15.6 Provider Model List
- LM Studio 必須和 Ollama、NVIDIA NIM 一樣支援設定視窗「刷新清單」。
- 可提供 OpenAI-compatible `/models` 的 provider 應優先使用下拉清單選模型；抓不到清單時才 fallback 到手動輸入。

## 16. 遠端指令協議與驗收規範

### 16.1 遠端指令協議 (Remote Directive Protocol)

本專案支援遠端 AI 協作，雙方 AI 透過結構化指令（Directive）進行引導與自動化操作：

- **結構化建議按鈕 (Suggestion Buttons)**：
  ```text
  [SUGGEST: button_text="🟢 安裝 VS Code" action="install_sop" sop_id="vscode_install"]
  ```

- **建議動作標籤 (Preferred Action Tags)**：
  ```text
  [ACTION:ADD_TASK sop_id="..."]
  [ACTION:EXECUTE_TASK task_id="..."]
  [ACTION:INSTALL_SOP sop_id="..."]
  [ACTION:COMPUTER_USE mode="prepare_vm_sandbox|open_file|open_url|install_sop" ...]
  [ACTION:BROWSER_USE mode="search|open|navigate|fetch_title|extract_text|snapshot" ...]
  ```

- **Double Agent Mode 分流**：當同時涉及本地 AI 與遠端 AI 時，本地 AI 應優先回覆，遠端 AI 再行跟進（Follow-up），避免阻礙使用者對話。

### 16.2 遠端驗收基準 (Remote Validation Checklist)

在驗證遠端協作變更時，必須執行並通過以下六種典型情境流程：

1. **`SUGGEST` 流程**：
   - **預期結果**：遠端訊息能正確渲染出真實按鈕，按鈕在 polling 時不會閃爍；點擊後能建立或沿用任務，且 UI 執行日誌顯示 `Suggestion clicked`。
2. **`INSTALL_SOP` 流程**：
   - **預期結果**：`[ACTION:INSTALL_SOP sop_id="..."]` 能在本機被執行，UI 執行日誌會先顯示 `Remote AI directive received`，接著顯示 `Started SOP task` 或 `Reused SOP task`（若失敗則顯示明確錯誤）。
3. **Double Agent Mode 流程**：
   - **預期結果**：本地 AI 先行回覆，UI 執行日誌顯示 `Double Agent Mode: Local AI answers first, Remote AI follow-up queued`，隨後遠端 AI 的回覆在背景排程完成後出現，整體流程不阻塞。
4. **連線生命週期流程**（raw TCP 用戶端，同一 process 內即可）：
   - **預期結果**：`disconnect` / `hello_cancel` / `hello_timeout` 後本機在數十毫秒內收到 FIN、session 狀態為 terminal 且 socket `destroyed: true`；非字串或超長 `sessionId` 收到 `hello_reject` 且不留在 `sessions`；連到不可達位址的 `connect()` 在 10 秒內以 `timed out` 失敗；terminal session 累積超過 32 筆時最舊者被淘汰、`liveSessionCount()` 不受影響。
5. **失敗回饋流程**：
   - **預期結果**：`remote-profile.json` 或邀請回應寫入失敗時，工作日誌出現對應語系的錯誤訊息；邀請回應失敗且邀請仍有效時視窗維持開啟、`pendingRemoteRequestId` 不被清空；邀請已失效時視窗收起。兩者都不會在畫面上留下「已儲存 / 已接受」的假象。
6. **訊框分段流程**（raw TCP 用戶端，同一 process 內即可）：
   - **預期結果**：CRLF、空行與跨封包 split 的 UTF-8 emoji 正確重組；壞 JSON 後仍能解析下一筆；單次 `data` 含 17 筆各約 1 MiB 的訊框全部接受；剛好 16 MiB 的訊框接受、多 1 byte 即 destroy；16 MiB 未完成訊框以 256 個 64 KiB chunk 送入時沒有全量 `Buffer.byteLength()` 重算。

### 16.3 其他診斷機制

- **重複指令抑制**：在短時間內收到的重複遠端 directive 將被忽略，並記錄 `Skipped duplicate remote directive`。
- **訊息追蹤識別**：指令接收日誌需包含 `msg:<id>` 標記，方便交叉對照是否為重複發送之遠端訊息。

---

## 17. 2026.06.09 完整國際化 (I18N) 與 UI/網路協定規格

### 17.1 雙語動態切換機制 (Bilingual UI Toggling)
- **零重載翻譯**：介面支援 `zh-TW` 與 `en-US` 雙語動態切換。
- **UI 元素涵蓋範圍**：工作清單、推薦清單、SOP 清單、AI Provider 設定視窗、Chalkboard 工具、經驗知識庫、以及系統對話視窗，皆需根據 `currentLocale` 即時更新。
- **詳情視窗與匯出文字不得寫死語系**：任務詳情（狀態 / 分類 / 動作 / SOP ID / 建立時間 / 執行記錄 / 無 SOP 替代字）、經驗詳情（來源 / 更新時間）與診斷視窗的標籤都必須走 `t()`；日期與經驗庫匯出時間戳須依 `currentLocale` 選擇 `zh-TW` / `en-US` 格式。切換語系時，已開啟的任務、經驗或診斷視窗必須立即以新語系重繪，不需關閉重開；關閉詳情或開啟診斷視窗時必須清除該詳情狀態，避免後續語系切換把舊內容蓋回共用 modal。診斷的 loading／ready／failed 三種狀態都由 `renderDiagnosticsModal()` 渲染，布林、缺值與空陣列也須本地化；重繪不得再次請求 `/api/diagnostics`，且 ready 狀態每次重繪後都要重新綁定複製摘要按鈕。
- **共用 modal 的晚回不得覆蓋新內容**：任務完整資料與診斷資料都可能在開啟後才返回；兩者必須在 await 前建立唯一識別，並在成功、API refusal 與網路錯誤分支確認該識別仍是目前 active modal。較新的任務、經驗或診斷視窗以及使用者的關閉操作，都必須使先前請求失效。
- **分類值只在渲染層本地化，儲存值不得改寫**：`task.category` 在 `tasks.json`、`/api/todo` 與匯出檔中一律保留建立當下的原值（可能是英文 SOP 分類、硬編「一般」或動態指令的 `SOP`）；任務卡片與詳情視窗顯示時必須經 `localizeCategory()` 翻譯，未知分類原樣顯示，空值在卡片退回 `task.general`、在詳情顯示 `—`。嚴禁為了畫面一致而改寫已儲存的分類或標題。
- **`categories` 字典必須涵蓋所有實際出現的分類值**：包含 16 支內建 SOP 的 `Category` 欄位、伺服器 fallback（`Maintenance`、`一般`）、動態指令任務（`SOP`），以及 **37 支內建 skill 的 15 個分類**（`Skills` 預設值 ＋ 14 個 Hermes 小寫值：ai、communication、creative、data、development、devops、iot、knowledge、media、meta、platform、productivity、research、security），且大小寫變體都要有鍵；新增 SOP／skill 時需同步補字典，否則該分類在另一語系會原樣外露。列舉分類時必須用真實 `parseSkillFrontmatter()`，不得只 grep frontmatter 的 `^category:` —— 18 支原生 skill 沒有 category 欄位，其值來自 parser 的 `|| 'Skills'` 預設。
- **Skills 面板的分組標題、來源標題與徽章 tooltip 都必須本地化**：`renderSkillList()` 的兩個 `createSidebarSectionHeader()` 都要吃 `localizeCategory(cat)`，不得直接印 `skill.category`；Hermes 來源標題走 `sidebar.skillSourceHermes`、徽章 tooltip 走 `sidebar.skillHermesBadgeTitle`，不得寫死英文。Skill 搜尋字串必須包含 `localizeCategory(skill.category)`，讓中文介面能直接搜分類名；`skillPlaceholder` 需如實列出可搜尋的欄位。skill 分類不進 `tasks.json`，因此不需 zh→en 反向映射。
- **I18N 字典必須是與語系無關的純資料**：`const I18N = {…}` 只在腳本載入時建立一次，字面量內**嚴禁出現 `currentLocale` 或任何隨時間變動的運算式**（含三元運算式），否則該鍵會被焊死在啟動語系，之後 `setLocale()` 不會重算。每個語系的字串一律放在自己的字典分支。回歸測試會分別以 zh-TW / en-US 載入字典、攤平比對，任何漂移的鍵都必須為空。
- **每支內建 SOP 在兩個語系都必須有 `sopUi` preset**（`title` / `description` / `category`），否則 zh-TW 側邊欄會直接顯示 SOP 檔內的英文名稱與描述。preset `title` 不得以引號或其他非字母數字字元開頭，因為 `getActionTitle()` 會先剝除 leading 非字母數字字元再判斷動詞；英文名稱建議用名詞片語，避免出現 `Install Back Up …` 這類雙動詞。
- **建立任務的兩個入口都必須本地化**：側邊欄 `queueSopTodo()` 與依 ID 建立 `queueSopTaskById()` 都要先經 `getLocalizedItem()` 再組 payload，不得各自取原始英文 `name` / `description` / `category`。
- **顯示動詞與執行階段必須分離**：`action` 只有 `install` / `uninstall` 兩種值，決定 executor 跑哪個 SOP 階段，**不得直接當成顯示動詞**。所有動詞文案（卡片標題、＋／▶ 按鈕 title、`sidebar.actionable` 徽章、加入／執行 log 與 chat bubble、任務卡片與詳情的動作 chip）都必須先經 `getDisplayAction(title, action)`：
  - `uninstall` 維持 `uninstall`；否則剝除開頭非字母數字字元後，只有開頭是 `安裝|下載` 或 `Install|Download` + 空白才判為 `install`，其餘一律為中性的 `run`（zh `執行` / en `Run`）。
  - `run` 時 `getActionTitle()` 必須原樣回傳標題，不得剝除 SOP 自己的動詞；＋ 按鈕改用 `task.addRunTask`，不得套用 `加入{action}清單`。
  - 判斷必須錨在標題開頭：`Scan and Install Drivers via Windows Update`、`檢查並安裝驅動程式` 句中的安裝字樣是 SOP 真正要做的事，不算誤導。
  - 這條規則保護的是移除 / 備份 / 還原 / 掃描型 SOP（目前為 `rec_remove_copilot`、`rec_backup`、`sys_backup_user_files`、`sys_restore_user_files`、`rec_driver_check`，皆無 `## Uninstall` 階段）。把破壞性動作顯示成「安裝」屬誤導文案，不得回歸。
  - **送出的 payload 與 `recommendedAction` 不得跟著改**：仍送原始 `action`，executor 仍跑 Install 階段；把 `recommendedAction` 改成 `uninstall` 會導向不存在的 `steps.uninstall`。
- **對話分頁動態過濾**：
  - 本機與遠端聊天分頁名稱在切換語系時需動態翻譯（例如：「本機對話 1」 ↔ 「Local Chat 1」）。
  - 對話分頁的過濾與翻譯必須使用非 ASCII 安全的正則表達式 `/^(?:本機對話|Local Chat)(?:\s+\d+)?$/i`，嚴禁使用 `\b`（單字邊界符）以防止在中文等非 ASCII 字元上發生比對失效。

### 17.2 硬體指標與空狀態動態插補 (Hardware Stats & Empty States)
- **硬體統計資訊**：CPU 規格、GPU 機型、RAM/記憶體容量與百分比、硬碟 S.M.A.R.T 健康度（良好/Good）與磁碟空間，其輸出格式與字串需根據目前語系進行插補與翻譯。
- **空狀態保護**：
  - 任務清單當無項目時，需動態顯示 `"No tasks pending"` 或 `"目前沒有待辦任務"`。
  - 渲染工作清單時，必須保留或動態重建 `#todoEmpty` 節點，嚴禁使用直接將容器清空且不復原節點之做法（例如：直接執行容器的 `.innerHTML = ''` 而未重建 `#todoEmpty`）。

### 17.3 點對點連線語系傳遞 (P2P Locale Propagation Protocol)
- **協定欄位擴充**：雙機點對點 TCP Socket 連線下，`chat_message` 訊息之 payload 必須攜帶 `locale` 屬性。
  ```json
  {
    "type": "chat_message",
    "text": "How is the weather today?",
    "locale": "en-US",
    "timestamp": 1780938724186
  }
  ```
- **遠端 AI 語系適配**：遠端端接收到 `chat_message` 時，必須自 payload 中提取 `locale`，並在調用本地 LLM 及建構 System Prompt 時將該 `locale` 傳入，使遠端 AI 能精確使用發問者的介面語系進行回應。

### 17.4 本地預設語言模型規格
- **預設模型名稱**：使用 `gemma4:e2b-it-qat`。
- **體積與加載效能**：模型下載體積需限制於 1.1GB 左右。應用程式於首次執行或啟動檢測時，需自動以該模型進行背景下載與初始化，以實現極速加載與低資源消耗。
- **備份與自動匹配**：
  - `llm.js` 偵測與自動選取邏輯中，除預設的 `gemma4:e2b-it-qat` 外，需優先尋找名稱中包含 `gemma` 的對話型模型作為本地 Ollama 引擎 fallback。
  - 當遠端或本機發起 `rec_pull_llm_model` SOP 時，均需調用該模型的 pull 與 verify 流程。

---

## 18. 2026.06.12 搜尋品質、影片年份權重排序與本地 Chalkboard 版面優化

### 18.1 本地 Chalkboard 版面優化 (Local Chalkboard Layout Fix)
- **滿版呈現**：當不在遠端連線模式（`inRemoteSession` 為 false）時，本地聊天產生的 Chalkboard Draft（例如查詢摘要、比較、天氣新聞等）必須預設以滿版（`position: 'full'`）呈現，避免被非必要地限制在左半邊。

### 18.2 DuckDuckGo 重定向跳轉修正與 Lite 引擎遷移 (DDG Redirect Fix & Lite Migration)
- **跳轉連結解析**：針對 DuckDuckGo 的跳轉連結（如 `//duckduckgo.com/l/?uddg=...` 格式之 URL），在解析前必須先將開頭的相對通訊協定 `//` 正常化為完整的 `https:`，以確保能夠通過正規表達式成功提取 `uddg` 參數中的目標 destination URL，使 AI 回答中的連結可以直接跳轉至來源網站。
- **Lite 引擎保護**：為避免高頻率查詢或中英夾雜的 site 搜尋在 DuckDuckGo HTML 介面觸發 202 阻擋，核心 `searchWebLinks` 正式遷移至不包含 anti-bot 及 JS 驗證碼的 DuckDuckGo Lite 版 (`https://lite.duckduckgo.com/lite/`)，並提供更強健的 `aTagRegex` 標籤提取與單雙引號寬鬆匹配，徹底提升搜尋成功率。

### 18.3 YouTube 影片年份權重排序與防過時機制 (YouTube Date Extraction & Score Weighted Ranking)
- **發布年份提取**：修改影片檢測邏輯，在判斷 YouTube 影片是否可播放 (`isYouTubeWatchPagePlayable`) 時，不再切片前 15,000 字元，而是讀取完整的 Watch page HTML，並以正規表達式從 `itemprop="datePublished"`、`itemprop="uploadDate"` 或 `publishDate` 等 JSON 設定檔欄位中精準提取影片的發布年份。
- **年份權重加權**：在對搜尋到的 YouTube 影片進行評分與排序 (`scoreVideoResult`) 時，引入發布年份權重調整：
  - &gt;= 2025 年的影片：加 10 分。
  - 2024 年的影片：加 6 分。
  - 2023 年的影片：加 3 分。
  - 2022 年的影片：加 1 分。
  - &lt;= 2021 年的影片：扣 6 分。
  藉此確保新影片排在前方，過時的預告片、反應片或無用片段被自動沉底過濾。
- **Playwright Chromium 執行路徑指定**：在背景使用 Playwright 啟動 Chromium 進行搜尋 fallback 時，必須在 launch config 中明確傳入 `executablePath: browserExe`，以確保即使系統 ms-playwright 全域路徑不存在，依然能正確調用本地 AppData 目錄管理的 Chromium 執行檔。

## 19. 2026.06.17 Chalkboard Markdown 表格純文字化

### 19.1 版本
- Runtime 版本號更新為 `2026.06.17`。
- 狀態列與 `/api/meta` 顯示版本仍以 `package.json` 為單一真相來源。

### 19.2 Markdown Table Normalization
- AI 將 Markdown table 寫入 Chalkboard 時，前端不得直接把 `| 欄位 |`、`|---|` 或 GFM 表格骨架畫到 canvas。
- Chalkboard draft 進入畫布前必須將 table rows 轉為短句格式，例如：`欄位A: 值A / 欄位B: 值B`。
- `##CHALKBOARD##` block、auto draft 與實際 canvas render 前都必須套用相同正規化規則，避免後端 draft normalization 或遠端同步後重新帶回 markdown 表格。

## 20. 2026.06.23 Language SOP 安裝/卸載穩定化

### 20.1 版本
- Runtime 版本號更新為 `2026.06.23`。
- 狀態列與 `/api/meta` 顯示版本仍以 `package.json` 為單一真相來源。

### 20.2 成功判準
- 多國語言 SOP 的 Check 階段必須以目前使用者的 `Get-WinUserLanguageList` 為主要判準；語言存在於使用者語言清單時，install action 可視為已完成。
- Install 階段的硬性成功條件是目標語系成功加入目前使用者語言清單；底層 Windows language package 或 optional capability 不得作為唯一成功判準。
- Uninstall 階段的硬性成功條件是目標語系成功自目前使用者語言清單移除；若 Windows 保留底層語言包但使用者語言清單已移除，應視為可接受結果並記錄 warning。

### 20.3 容錯與安全
- `Install-Language` 應優先使用，並在支援時帶入 `CopyToSettings = false`，避免不必要地修改系統/歡迎畫面語系。
- `Install-Language` 失敗時可 fallback 至 `Add-WindowsCapability`；`Language.Basic` 盡量安裝，OCR、Speech、TextToSpeech、Handwriting 等 optional capability 應 best-effort 處理並記錄 warning。
- `Uninstall-Language` 與 `Remove-WindowsCapability` 應 best-effort 處理；Windows 因原始安裝語言、目前 UI 語言、版本限制或功能包鎖定而拒絕移除時，不得在使用者語言清單已移除的情況下誤判整體卸載失敗。
- SOP 必須保留原始 Windows 安裝語言不可移除、以及系統至少保留一個使用者語言的防呆檢查。

## 21. 2026.06.23 Visual Agent 品牌與資料路徑規格

### 21.1 產品命名
- 使用者可見產品名稱統一為 `Visual Agent`。
- repo、npm package、User-Agent 與 AppData 新路徑統一使用 `visual-agent`。
- 遠端雙 AI 協作模式正式命名為 `Double Agent Mode`；`Local AI`、`Remote AI`、`Remote User` 等角色名稱保留，用於對話來源與狀態辨識。

### 21.2 核心定位
- 對外定位句統一為「可視化、可塗鴉、可協作的本地 AI PC Agent」。
- 文件、README、Tauri window title、HTML title、status bar、welcome message、技能來源分組與 SOP/Plugin/Experience 標頭應使用 `Visual Agent`。

### 21.3 資料路徑
- 新安裝與新資料應寫入 `%APPDATA%\visual-agent`。
- 因專案尚未公開發布，不保留舊 `aipc-agent` AppData、localStorage 或 package name 相容層。
- Browser runtime、LLM config、tasks、SOP、skills、plugins 與 experience logs 皆以 `visual-agent` 作為唯一資料根目錄。

## 22. 2026.06.30 Browser Use / Agent Loop 即時查詢規格

### 22.1 版本
- Runtime 版本號更新為 `2026.6.30`。
- 狀態列與 `/api/meta` 顯示版本仍以 `package.json` 為單一真相來源。

### 22.2 Browser Use 內容取得
- `BROWSER_USE mode="extract_text"` 若帶有 `url`，runtime 必須先開啟或抓取該 URL，再抽取頁面文字；不得忽略 URL 而只讀取目前 Browser session。
- 若 Playwright Chromium 尚未安裝，`extract_text url="..."` 應 fallback 到 server-side fetch，將 HTML 轉成可讀純文字。
- `search` 只回網址不足以完成天氣、新聞、價格、股價等 current-info 任務；runtime 必須自動抽取至少前 1-2 個可信搜尋結果內容，再交給 LLM 整理答案。

### 22.3 Agent Loop Observation
- Visual Agent 使用自訂 `[ACTION:...]` 協議時，工具結果回填需使用可攜的「工具觀察結果」訊息，避免 OpenAI-compatible provider 不支援原生 `role: tool` 而拒收或忽略。
- Agent Loop 收到工具觀察結果後，若已有足夠事實必須直接回答使用者；若結果只有連結或空內容，才繼續輸出下一個 ACTION。

### 22.4 Game Research
- 遊戲攻略查詢不得只回傳攻略文章與 YouTube 連結清單。
- Game research workflow 必須抽取至少 1-2 個高品質攻略來源內容，先整理可執行攻略重點，再附來源文章與影片連結。
- 若 LLM 不可用，runtime 仍應從已抽取來源文字產生 fallback 摘要，避免使用者只拿到 link list。

### 22.5 Startup Port Guard
- 後端啟動前必須檢查 HTTP API `3210` 與 Remote Agent TCP `19168` 是否可用。
- 若 port 已被既有 Visual Agent 或其他程序佔用，啟動程序必須明確輸出佔用 port 與 PID，並以非零 exit code 結束。
- 不得在 port 佔用時輸出誤導性的 started 訊息，避免使用者誤以為 `npm start` 已常駐。

## 23. 2026.07.07 Public Readiness 與診斷規格

### 23.1 版本
- Runtime 版本號更新為 `2026.7.7`。
- 狀態列與 `/api/meta` 顯示版本仍以 `package.json` 為單一真相來源。

### 23.2 診斷 API
- 後端必須提供 `GET /api/diagnostics`，回傳 app 版本、PID、Node 版本、平台、AppData 路徑、HTTP/Remote port owner、LLM provider/model 狀態、Browser runtime 狀態、任務/SOP/Skill 數量與 debug log tail。
- 診斷 API 不得依賴 LLM 對話成功；即使 Ollama 或 Browser runtime 缺失，也必須回傳可讀狀態。
- debug log 僅回傳末段，避免一次暴露過多本機紀錄；讀取只碰檔案尾端（預設 256 KiB 窗口），不得把整份 `debug.log` 讀進記憶體。
- `debug.log` 寫入必須有上限：超過 1 MiB 時只保留尾端約一半，並從完整行開始（丟棄可能截斷的 UTF-8 字元），避免長期執行後無限成長。

### 23.3 UI 診斷
- UI 必須提供「診斷資訊」入口（標題列「說明」選單），讓使用者在回報 issue 前可複製診斷摘要。
- 「說明」選單另提供「關於」，開啟專案 GitHub repository。
- 診斷資訊需明確標示 Browser Use、Ollama/model、port、AppData 與 debug log 末段。

### 23.4 Public Preview 驗收
- README 必須包含 public preview 檢查清單與乾淨機器驗收流程。
- 乾淨機器驗收至少涵蓋 `npm install`、`npm start`、首次 UI 啟動、AI 引擎狀態、Browser runtime 補裝、即時資訊查詢、遊戲攻略摘要與低風險 SOP 任務執行。

### 23.5 遊戲新作與推薦查詢
- 「最近有什麼新遊戲」、「最新 Steam 新作」、「PS5 / Switch / Xbox 新遊戲推薦」屬於即時資訊查詢。
- 若模型未輸出 Browser Use ACTION，runtime 必須自動補 current-info search，抽取來源內容後再交回 Agent Loop，不得只回「馬上幫你查」就停止。

### 23.6 Web Research Agent Loop 保底
- 只要判定為 web research intent，若模型未輸出 ACTION，runtime 必須自動執行 search，抽取前 2 筆來源內容，再交回 Agent Loop summarizing。
- Agent Loop observation 必須集中封裝，避免各 action 路徑自行拼接不一致的 observation message。
- 前端必須顯示 Agent 狀態事件：planning、searching、extracting、summarizing、done；不得只顯示靜態「思考中」。
- 有工具結果時，最終回覆必須是可讀答案；禁止只回「已執行指定動作」或空控制碼。模型仍不可用時，runtime 必須以來源摘要做 fallback。

## 24. 2026.07.15 意圖辨識與 Chalkboard 內容規格

### 24.1 版本
- Runtime 版本號為 `2026.7.15`；`package.json` 是版本單一真相來源。

### 24.2 創作/開發意圖
- 使用者要求設計、撰寫或修改程式、網站、小遊戲時，必須視為創作或開發請求，直接協助實作。
- 不得因訊息含有「遊戲」就新增或建議 Steam；LLM 不可用的 fallback 也只能在明確出現 `Steam` 時建立 Steam 任務。

### 24.3 Chalkboard 頁面與摘要
- Chalkboard 必須支援多頁：新增頁、前後切換、頁碼指示與每頁獨立 Undo / Redo history。
- 垃圾桶必須永久刪除目前頁，並切換至相鄰頁；不得刪除其他頁。最後一頁刪除後保留新的空白第 1 頁。
- AI Chalkboard僅可呈現新的可執行結論：最多 4 條、每條最多 64 字、去除重複與 Markdown/數字前綴。
- Canvas renderer 不得自行為 AI Chalkboard條目加上數字編號；完整說明保留在聊天面板。
- 新聞或即時資訊摘要例外可使用 6 行：最多 5 個短標題與 1 行趨勢總結；不得把第一則新聞內文當成Chalkboard摘要。
- 遊戲發售/Steam 表格必須抽取日期、遊戲名稱與類型，顯示前 5 列與總筆數摘要。
- 若 API 回傳 `chalkboardDraft`，前端必須優先使用該結構化資料；入口頁與前端主程式不得被瀏覽器快取。

### 24.4 一般聊天效能
- 一般對話不得為了建構 prompt 對全部 SOP 執行 runtime check；只有系統任務才更新即時 SOP 狀態。
- WMI、GPU counter 與 NVIDIA 硬體探測僅限硬體查詢，非硬體對話必須跳過。

### 24.5 研究型追問承接
- 當上一則使用者訊息為遊戲新聞/即時研究，後續 100 字內的平台或篩選短句必須繼承前題，產生具體研究 query 並啟用 Browser Use fallback。
- 平台篩選追問不得退化成名詞解釋；例如「最新遊戲新聞」後的「純 PC 平台」必須回答最新 PC 遊戲新聞。

## 25. 2026.07.16 Agent Loop 與說明選單規格

### 25.1 版本
- Runtime 版本號為 `2026.7.16`；此節為歷史規格，現行版本以第 26 節為準。

### 25.2 說明選單
- 標題列「說明」必須提供下拉：診斷資訊、關於。
- 診斷資訊開啟既有 diagnostics modal 與複製摘要能力。
- 關於必須開啟 GitHub repo `https://github.com/anomixer/visual-agent`。

### 25.3 禁止冗長 interim plan
- 前端不得在送出查詢後先插入「我先給你一個處理計畫…」這類固定計畫泡泡。
- 長任務進度以 thinking bubble + `/api/agent-status/:runId` 顯示。

### 25.4 Agent Loop 最終答案
- 有 web 工具觀察結果時必須進入 summarize loop；最終回覆不得只剩 ACTION 控制碼或「已執行指定動作」。
- 空回覆、純控制碼、空話（馬上幫你查）視為不可用，需重試 summarize 或以抽取來源做 fallback。
- 本機任務類 ACTION（ADD_TASK / EXECUTE_TASK / INSTALL_SOP / CREATE_*_SOP）必須寫入可讀 action summary，且不必強制走 web research loop。
- Browser Use 參數需相容 `mode`/`action` 與有無引號；search 缺 query 時以使用者原句或 research intent 補上。

### 25.5 LLM 傳輸
- chat history 的 role 必須可被 OpenAI-compatible / Ollama 接受；無 tool_call_id 的 tool role 需映射為 user。
- 回應解析需相容 array content 與 reasoning 欄位，避免被誤判為空內容。

### 25.6 Chalkboard 本月新作 / 遊戲清單草稿
- 當回覆為本月新作、新遊戲推薦、上市清單時，auto draft 必須解析遊戲條目，不得只取前 1–2 句 intro。
- 支援格式至少包含：`7/2《遊戲名》（平台）` 換行簡介、以及 `《遊戲名》：一句話`。
- list/news layout 允許最多 8 條、每條最多 96 字；可含 1 行趨勢總結。
- Chalkboard 標題優先使用「本月新作速覽」類短標題，完整長文仍保留在聊天面板。
- list/news 渲染應使用較密字級；若條目超出目前頁可用高度，必須自動建立下一頁續寫，不得靜默裁切。

## 26. 2026.07.28 Chalkboard 視覺辨識規格

### 26.1 版本
- Runtime 版本號為 `2026.7.28`；`package.json` 是版本單一真相來源。

### 26.2 圖片附件品質與模型行為
- Chalkboard 附件必須輸出為 PNG，不得以 JPEG 壓縮細小粉筆筆觸或手寫文字。
- 附件應裁切至實際畫面內容並保留適當留白，最長邊不得超過 1600px；空白畫布不得送出附件。
- 有附件時，模型必須優先檢視手寫文字、標籤、圖表、箭頭與置入圖片。細節無法辨識時必須明確告知，不得猜測。
- 優先使用使用者設定的 Vision Model；未設定且目前模型不支援視覺時，應自動從可用模型選擇可辨識視覺的模型。
- Provider 或模型拒絕圖片時，系統必須以文字清楚告知「圖片辨識失敗」，並提示設定 Vision Model 或補充關鍵文字後再提供文字協助。
- 文字模型若靜默接受請求卻忽略圖片，系統必須攔截該路徑，明確回覆「圖片已收到，但模型不支援辨識」；不得讓模型誤稱未收到附件。
- 附圖開關啟用後，已啟用的 Chalkboard 必須匯出目前可見畫布，不得因 `hasUserContent` 與 Undo／頁面還原狀態不同而漏送。
- Vision Model 偵測必須支援 `qwen2.5vl:7b` 等無連字號的 Qwen VL 命名，並同步套用於設定 UI 與實際送圖路徑。

## 27. 2026.10.28 Consent 確認鏈與本機多對話規格

### 27.1 動作提案與確認
- 提案、確認與執行必須使用同一套 `parseActionArg` / `parseBrowserUseMode`（`src/agent/actions.js`），支援 `key="value"`、`key = 'value'`、`key=value` 與 Browser Use 的 `mode` / `action` 別名。
- `pendingActions[].description` 必須包含完整 ACTION 字串；若提案對應 SOP 安裝或移除，必須附上解析後的操作，例如 `INSTALL_SOP sop_id="chrome" [uninstall]`。
- Approval 必須在建立時固定 SOP 操作。確認後即使 SOP runtime 快取已翻轉，任務與執行仍使用畫面顯示、使用者批准的操作。
- 確認請求 body 只允許 `approvedActionId`、`localChatSessionId`、`history`、`locale`；後端不得以 request 的 `message` 取代已批准 ACTION。
- 所有 ACTION dispatcher 必須以完整第一個 token 精確比對命令，不得使用前綴 `startsWith`；未知命令（如 `BROWSER_USE_EXTRA`）不得落入真實分支。

### 27.2 任務刪除
- `REMOVE_TASK` 對 `running` 任務必須拒絕並回報原因，不得從清單移除。
- 清單中存在任何 `running` 任務時，`CLEAR_ALL` 必須拒絕整次清空，保留全部任務。
- 拒絕操作時回應的 `task` 必須為 `false`，不得宣稱已變更。
- 其他任務執行中時，允許移除 `pending` / `success` / `failed` 任務。

### 27.3 本機多對話
- 聊天回覆、錯誤、`aiWarning`、中止訊息與確認結果都必須寫回發起請求的 local chat session；完成時不得改動目前選取分頁的訊息或 DOM。
- `pendingActions` 必須保存在訊息的 `messages[]` 並隨 session 持久化；切換分頁、重繪後仍須還原按鈕與狀態（已確認 / 失敗 / 過期）。
- 確認流程與一般送出共用 local pending 鎖；請求 settle 前重複或平行確認不得產生第二次請求。
- Stop 只 abort 現有請求，pending 鎖保留至請求 settle；確認 API 成功後若在 `loadTodo()` 期間被 abort，不得呼叫 `executeTask`，並須明確告知任務仍保留在工作清單。
- Clear Chat 與關閉本機分頁必須共用同一個 request invalidation 路徑，且只在 request context 的發起 session ID 與目前 local active controller 同時匹配時作廢：設 `invalidated`、停止該請求 polling／thinking、abort transport、立即清空 context／controller 並更新送出按鈕。晚到回應不得重新加入訊息、改寫已移除 session 的 history、顯示取消／錯誤、改寫 approval 狀態、套用 Chalkboard draft、刷新側邊欄，或在 `loadTodo()` 後切分頁、展開日誌或執行任務。清除或關閉其他分頁不得影響發起請求；舊請求結束也不得清除 replacement 的 controller／context。後端已接受的工作不在可撤回範圍；Stop／Clear／Close 會作廢尚未完成或尚未套用的 Chalkboard draft，已排程的 RAF 與 readiness retry 也不得再修改畫布。
- 關閉分頁前必須保留既有空 ID 與「至少一個本機分頁」守門；關閉最後一個分頁是 no-op，不得作廢其進行中的請求。只有通過守門且目標確實是擁有者時，才執行與 Clear Chat 相同的作廢流程。

### 27.4 Agent Loop 請求級預算
- `/api/chat` 必須在處理 request 的入口建立唯一 `AgentLoopBudget`；首輪 ACTION、自動即時資訊搜尋 / 抽取、Agent Loop 工具與每輪 LLM 呼叫都共用同一 8 turns / 12 tools / 180 秒上限。
- 首輪 ACTION 進入執行前必須經 `takeActions()`（完整字串去重、工具數與 deadline 檢查）；自動抽取每次抓頁前必須取得工具額度，搜尋前必須確認仍有預算。
- Agent Loop 必須先分流待確認的系統變更動作，再以其餘動作計入工具上限；待確認動作不得佔用實際工具額度。
- 工具與 LLM 呼叫前必須檢查 abort；頁面抓取、Browser Use 搜尋 / 抽取 / `fetch_title`、`searchWebLinks` 與瀏覽器搜尋 fallback 必須接收 `signal` 與剩餘 timeout。
- 提前 return 的專用工作流（手動 Browser Use API、財報活頁簿、遊戲攻略）不在同一預算內，文件不得宣稱其已受此上限約束；這些流程必須接收並檢查 abort，且仍使用各自 timeout。Playwright 已發出的導覽不支援中途取消。

### 27.5 驗收方式
- 後端 consent 行為以真實 Express app + 真實 HTTP（loopback ephemeral port、`/api/meta` token）驗證；SOP、LLM、Browser、檔案系統與時間必須隔離。
- UI 行為以 `public/app.js` 的真實 top-level 函式搭配最小 DOM 驗證，不得複製貼上另一份實作。
- 預算行為以 scripted chat hook 驗證：13 個相異首輪動作只產生 12 次工具呼叫、搜尋與自動抽取共用額度、deadline 到期後首輪工具為 0，以及 Loop 待確認動作不佔工具額度。
- 完整 suite 必須在暫存 APPDATA / LOCALAPPDATA 下執行，避免污染使用者設定。





## 28. 2026.11.30 遠端資料邊界正規化規格

### 28.1 單一正規化模組
- 遠端 profile 與 session metadata 的正規化必須集中於 `src/remote-profile.js`，不得在 routes、service 與前端各自重寫規則。
- `REMOTE_PROFILE_LIMITS` 固定為 `machineName` / `userName` / `agentName` 256、`ip` 64、`locale` 32 字元。
- 字串正規化必須先將控制字元轉為空白、trim、截斷至上限、再 trimEnd；route、save、load 反覆正規化必須收斂，不得逐次縮短。
- 時間欄位必須先通過 `Date.parse` 有限值檢查；數值欄位必須拒絕非有限值並套用 min／max；物件、布林或 coercion trap 一律視為無效值。

### 28.2 協定進出邊界
- `hello` / `hello_ack` profile、`hello_reject` / `hello_cancel` / `hello_timeout` / `disconnect` 原因、`model_share_*` 欄位、`ai_status` 標籤與時間、Chalkboard 與畫面寬高／revision、IP 都必須在寫入 session 或回呼下游前正規化。
- `hello_ack` 的 `acceptedBy` 不得覆寫本機 `session.local`；本機身分只由 `connect()` / `respondToSession()` 決定。
- `pendingApprovals` 只外送摘要（id、host、machineName、userName、agentName、ip、pendingExpiresAt），不得包含 `messages`、歷史或內部欄位。
- `handleSocketData()` 必須區分 JSON 解析失敗（`Remote payload parse failed`）與 handler 例外（`Remote payload handler failed`）；單一 handler 拋錯不得吞掉同一 chunk 後續訊框。
- 本機 `sendSystemMessage()` 文字上限 512；`sendChatMessage()` 明文不得截斷。協定幀格式、session 名額、訊息位元組預算與 Chalkboard revision 語意不得變更。

### 28.3 本機 profile 與 API
- `POST /api/remote/profile` 對已知欄位收到非字串時必須回 400 JSON，且不得寫入磁碟。
- 寫入前必須正規化並只保留 5 個已知欄位；未知欄位不得落地。超長或含控制字元的輸入必須先收斂再儲存。
- `loadRemoteProfile()` 讀到壞型別或未知鍵時必須逐欄 fallback 並保留其他合法欄位，不得整份退回預設值。

### 28.4 消費者容錯
- prompt 組字、硬體狀態回覆、磁碟摘要、Chalkboard context 與 peer continuation 必須容忍壞型別並使用安全 fallback；磁碟摘要遇壞值須降級為 `0GB`，不得整段拋錯。
- 前端 `escapeHtml()` 只接受 string／number／boolean；`getSecondsRemaining()` 必須驗證日期；mention、排序、hint、sender 與 render signature 必須以正規化字串運作，彈窗只讀摘要欄位。

### 28.5 驗收方式
- 協定與持久化行為以真實 `RemoteAgentService`、假 socket 與真實 server harness 驗證；不得啟動真實 PowerShell、外掛或安裝。
- 前端行為以 `public/app.js` 真實函式搭配最小 DOM 驗證；彈窗以 7 欄摘要重現，壞日期倒數為空且不拋錯。
- 突變探針至少涵蓋：移除 `trimEnd` 收斂、保留未知 profile 鍵、彈窗改讀完整 session、`escapeHtml` 對任意值 `String()`、`Date.parse(String(value))`、移除 profile route 型別守門、`pendingApprovals` 回到完整 session。
