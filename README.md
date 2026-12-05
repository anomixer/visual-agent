# Visual Agent Beta

> 當前版本：**2026.11.30** · 官方網站：https://anomixer.github.io/visual-agent/

> [!NOTE]
> **本程式目前建議視為 public preview 候選版本**。它已能完成主要本地 Agent 工作流，但仍可能因模型、Browser runtime、Windows 權限或網路狀態而失敗。執行系統變更前請先確認任務內容。

> 可視化、可塗鴉、可協作的 AI 管家
> by [anomixer](https://github.com/anomixer)

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-brightgreen)](https://nodejs.org/)
[![Ollama](https://img.shields.io/badge/Ollama-0.17%2B-blue)](https://ollama.com/)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D4)](https://www.microsoft.com/windows)

English: [README-en.md](./README-en.md)

---

## 這是什麼？

**Visual Agent** 是一個運行於本地端、兼具安全感知與自我進化能力的 Windows 系統自動化管家。我們拋棄了傳統命令行（CLI）Agent 的高風險操作與簡陋介面，打造出**純圖形介面 (Pure-GUI)** 的視覺化控制中心。

不僅能透過直觀的對話與標準作業程序（SOP）來自動化設定、監控與修復您的 PC，更具備以下突破性優勢：

- **🌐 Double Agent Mode**：支援兩台實體電腦透過專用通訊協議連線，本地 AI 先答、遠端 AI 隨後補充，輕鬆實現多機協同對話與管理。或請遠端朋友與AI一起幫你解決電腦問題。
- **🎨 互動式 Chalkboard 共享**：內建粉筆畫布與多模態視覺理解。遠端連線時可即時共享 Chalkboard快照，隨手塗鴉、放圖、標記即可讓 AI 看懂並提供精準建議。
- **📊 圓圈式 (Circular Gauge) 硬體環形監控**：即時探測 CPU、GPU、RAM、Disk，並能透過專屬插件精準監控 NVIDIA 顯示卡的溫度、VRAM 與即時負載。
- **🔍 Browser Use 聯網即時查詢**：當本地知識不足時，AI 能夠自動呼叫 Browser Use 搜尋、抽取來源頁面文字並整理答案，支援天氣、新聞與最新股價等即時資訊。
- **⚡ 雙向自動化軟體管理**：整合 winget、Microsoft Store、GitHub Releases，為 Chrome、Steam、Office 等常用工具打造防錯的「安裝與移除」雙向 SOP 執行鏈。
- **⚗️ 整合 19 個 Hermes Agent 領域知識庫**：融合來自 NousResearch 專業級 Hermes Agent 的 19 大領域 Skills，在 AI 對話時動態注入，涵蓋 Data Science、DevOps、Red Teaming、自動化代理等深度背景，回答更專業。
- **🛡️ Consent-before-action 安全防護**：AI 執行任何系統變更（如安裝、修改設定）前，均會先將其新增至待辦任務清單，等待使用者手動點擊確認後才執行，防止無人值守的自動修改與潛在風險。
- **🧠 經驗學習與自我進化**：每次任務執行的成敗皆會沉澱至本地經驗庫（Exp），AI 會自動讀取並進行敏感資訊遮罩，並在下一次類似任務中主動避坑，實現軟體層面的持續進化。

```text
你說：「幫我移除 Copilot」
它就：建立任務 -> 提示建議執行按鈕 -> 您點擊確認 -> 提權執行 SOP 內容 -> 修改系統設定 -> 驗證結果 -> 寫入經驗庫
```

---

## 功能一覽

| 功能 | 說明 |
|------|------|
| 推薦清單 | 常用系統優化與安裝項目，支援搜尋、加入任務、立即執行 |
| SOP 清單 | 左側可切換查看全部 SOP，支援依名稱、ID、分類搜尋與直接執行。卡片動詞依 SOP 實際行為顯示：安裝、解除安裝，或備份 / 還原 / 移除 / 掃描類的「執行」，不會把移除項目寫成安裝 |
| 工作清單 | 顯示任務狀態、進度與結果，支援 JSON 匯出匯入；匯出優先使用原生另存新檔，失敗時的瀏覽器下載同樣保留完整執行記錄。匯入檔會先驗證必要標題、ID、動作、進度、日期與每筆執行記錄等欄位，格式不符時整批拒絕並保留原有清單；任務詳情也會略過既有壞記錄，避免舊檔讓視窗崩潰。加入或刪除任務失敗時，工作日誌會顯示伺服器回覆的原因；選取的匯入檔讀取失敗時也會顯示原因，不會默默沒有反應。任務分類依介面語系顯示，儲存的原始值與匯出內容不受影響；已開啟的任務詳情會隨語系切換立即更新，晚到的任務或診斷資料不會覆蓋較新的視窗，也不會重新開啟已關閉的視窗。程式被強制結束時，執行中的任務會在下次啟動標為失敗，並保留中斷前的執行記錄與進度。完成或崩潰時會先把終端狀態與最後一筆記錄寫入復原 sidecar，只在 `tasks.json` 保存成功後才清除；最終保存失敗時，下次啟動可還原真正的完成狀態，新任務也必須先保存上一筆結果才能開始。sidecar 暫時無法讀取時會原樣保留磁碟狀態與復原資料、記錄錯誤並拒絕新任務，之後重啟或重試成功讀取才繼續復原，不會先把任務降級為中斷失敗再刪掉細節。重疊輪詢不會覆蓋較新的任務狀態，也無法撤回成功的加入或刪除；完成通知與 Browser 安裝佇列會隨實際接受的快照同步。啟動時會先淨化 `tasks.json`：非物件、缺少 ID／標題或重複 ID 的任務會在工作日志記錄後丟棄，不是陣列的任務清單會重置為空；健康的檔案與缺少 `todoList` 的檔案不會被重寫，壞檔因此能自我修復而不影響可用任務 |
| AI 對話 | 支援 Ollama、本機 OpenAI-compatible API 與雲端 Provider |
| Provider 設定 | 可設定 Provider、Base URL、API Key、OAuth 2.0 與模型名稱 |
| 安全互動 | 採用 consent-before-action，先建議再由使用者確認執行 |
| 本機 CLI 委派 | 以 `!cli` 把明確工作交給已登入的 claude / codex，回報輸出摘要與 git 差異 |
| 工作日誌 | 即時顯示 SOP 執行輸出，進度類訊息會原地更新 |
| 經驗庫 | 自動累積任務經驗摘要，支援搜尋、SOP 篩選與老司機備忘錄；已開啟的經驗詳情會隨語系切換立即更新。清單與聊天注入兩條讀取路徑都逐檔隔離：某個 `exp-YYYYMMDD.md` 實際是目錄、被鎖定或權限不足時，只跳過該檔並留下警告，其餘經驗仍正常顯示，重複輪詢不會整份失敗，聊天也不會因此失去全部經驗建議；全部檔都壞掉時顯示空清單而非錯誤 |
| Chalkboard | 中央 Chalkboard支援粉筆塗寫、局部板擦、圖形、圖片放置、文字框與 PNG 匯出；AI draft 會拒絕晚回，Stop、Clear、換頁或直接編輯後不再覆蓋較新畫布，舊 draft 也不會再套到已切換或斷線的 remote session 畫布。遠端圖片的 revision、載入與去重狀態依 session 隔離；刪除 session 時會釋放追蹤資料、尚未套用的完整圖片與重試計時器，斷線但保留的 session 仍可阻擋重放 |
| 硬體監控 | 顯示 CPU、GPU、RAM、Disk 與 NVIDIA GPU 溫度；重疊探測共用，內建探測可隨聊天停止或遠端斷線取消 |
| 插件系統 | 可用 `.js` 擴充系統監控能力；外掛可接收選用的 `{ signal }` 並自行中止內部工作 |
| 診斷資訊 | 顯示版本、連接埠、AI、Browser、資料狀態與 debug log 尾端；已開啟視窗切換語系時，成功、載入中或失敗內容都會立即更新，不重新請求，複製摘要仍可使用 |
| 自動初始化 | 首次執行可自動安裝 Ollama 與預設模型 |
| Tauri 打包 | 可打包成獨立 Windows EXE，Node 後端以 sidecar 方式隨附 |

---

## 安全與資料操作行為

- **本機 API 預設鎖本機**：HTTP API 只綁 `127.0.0.1`，並檢查 Host、Origin 與每個程式 process 隨機產生的 local API token；跨來源網頁不能直接呼叫本機 SOP / PowerShell API。
- **AI 提出的系統變更需要精確確認**：後端保留原始 ACTION，確認憑證綁定動作、SOP 操作與聊天 session，5 分鐘有效且只能使用一次；不是只由前端隱藏按鈕。確認畫面會顯示完整指令與要安裝或移除的目標，批准後只執行該動作，不會被確認文字或後續輪次替換。
- **Agent Loop 每輪都需確認**：需要系統變更的動作即使出現在後續工具輪次，也會轉成待確認，不會因首輪已通過就直接執行。未知或偽裝的命令前綴（例如 `BROWSER_USE_EXTRA`）不會落入真實執行分支。
- **外部內容預設視為不可信**：AI、遠端 peer 與經驗庫的 Markdown 都經共同淨化出口；淨化元件失效時會退回純文字。外部文字抓取另有限制公開網址、DNS / redirect 重驗、時間與大小上限；IPv6 會先正規化，IPv4-mapped 位址會解碼回 IPv4 後套用相同封鎖範圍，十六進位寫法不能繞過 private / loopback 檢查。timeout／Stop 在 DNS 解析前就生效，晚到的解析結果不會再建立 HTTP request。
- **對話與 Agent Loop 有共用上限、可中止**：每個聊天請求共用 8 turns、12 次工具呼叫與 180 秒 deadline，涵蓋首輪 ACTION、自動即時資訊搜尋 / 抽取、迴圈工具與 LLM 呼叫；重複動作不重跑，待確認動作也不佔工具額度。停止對話會中止 LLM / streaming、搜尋、抽取與後續工具；Playwright 已發出的頁面導覽仍可能等到自身 timeout。手動 Browser Use、財報與遊戲攻略等提前結束的專用流程會一併停止，但仍使用各自 timeout。
- **多對話不串台**：切換本機對話分頁時，進行中的回覆、錯誤與確認結果只會寫回原分頁；待確認按鈕會隨訊息保存，切回分頁仍可看到，且請求完成前不會重複送出。清除或關閉某個本機分頁時，只作廢並中止該分頁的在途聊天或確認請求，晚到回覆、拒絕與錯誤不會填回已清除內容或修改已移除分頁，也不會再觸發 Chalkboard、側邊欄、任務切頁或執行；清除或關閉其他分頁不影響發起分頁，同一分頁可立即開始新請求。關閉最後一個分頁仍會保留它，且不作廢進行中的請求。此前端保護不能撤回後端已接受的工作；尚未完成或已排程的 Chalkboard draft 則會隨 Stop／Clear／Close 作廢，API 晚回、RAF 與 readiness retry 都不會再修改畫布。
- **遠端 AI 逾時與斷線會取消**：同一個遠端 session 的回覆依序處理，最多容納 4 項（含正在執行者），超出時立即回報錯誤。單則 190 秒期限從加入佇列起算，排隊時間也計入預算；逾時會取消在途 LLM 與硬體探測並顯示錯誤，過期的排隊工作不會啟動，晚到的回覆也不會再送出。過期項目結算後會立即停止外層排程，不會同時啟動兩項後繼工作、讓取消遺漏工作或誤報閒置。對方斷線時會同時取消正在執行與排隊的回覆，不留下無人處理的拒絕或繼續消耗 LLM 資源。
- **遠端聊天 Stop 會中止本機 AI 與後續補充**：在遠端聊天要求本機 AI 回覆時按 Stop，會中止伺服器端硬體探測與 LLM；即使 provider 忽略取消訊號而晚到，也不會再送出 AI 回覆。Double Agent 只有在本地 AI 成功且狀態更新完成後才送出遠端補充，並共用同一個 Stop 訊號；狀態更新或補充請求期間按 Stop 都不會再送訊息，AI 狀態會恢復待命。遠端補充的 API refusal 與真正網路失敗會明確顯示，取消後不會再跳出晚到失敗；但 peer 已接受的工作沒有撤回機制。
- **遠端訊息欄位有型別防線**：連線送出的聊天、畫面、系統與 Chalkboard 訊息會先正規化字串與數值欄位，錯誤型別不會進入 session 狀態或傳給 AI；前端渲染也保留容錯，壞 caption 或文字不會讓整個聊天視窗崩潰。每個 session 的訊息歷史同時限制為最多 120 筆與 32 MiB 字串內容，超出時優先淘汰最舊訊息，避免多張畫面分享長期佔滿記憶體。刪除尚未接受的連線邀請時，也會清除邀請逾時計時器與 socket。
- **遠端 metadata 與本機 profile 一律先正規化**：peer 送來的 `hello` profile、AI 狀態、model share、Chalkboard 與畫面尺寸、斷線原因等欄位，以及磁碟上的 `remote-profile.json`，都先走同一套規則再進入狀態：長度有上限、控制字元攤平、未知鍵不保留，物件或 coercion trap 不會流進 prompt 組字、硬體回覆或磁碟摘要。`POST /api/remote/profile` 對非字串的已知欄位回 400 且不寫檔；壞掉的既有檔案逐欄 fallback，不會讓整份身分退回預設值。待確認邀請只外送 7 欄摘要、不含聊天歷史，彈窗也只讀這份摘要，壞日期倒數不會拋錯。
- **聊天請求 metadata 與歷史一律先正規化且有界**：`/api/chat` 在進入主 try 之前就會用到 session id、agent run id 與 approval id，因此三者只接受字串（run id 另允許有限數值），物件或 coercion trap 只會變成空值，不會在 try 之外拋錯成 500。客戶端送來的歷史會先正規化再做意圖推論與儲存；每份歷史只保留最近 6 輪，per-session 歷史 Map 上限 64 個並以最近使用淘汰；Anthropic 傳輸層與其他 provider 一樣輸出正規化歷史。
- **硬體探測可取消且不重複**：停止聊天會中止本機硬體探測；遠端 AI 逾時或斷線也會取消其 PowerShell／`nvidia-smi`。重疊的 UI 與遠端呼叫共用同一次探測，取消其中一個訂閱不會中斷其他呼叫；硬體狀態回覆會沿用已取得的資料，不再探測兩次。忽略 `{ signal }` 的自訂外掛無法被強制中止。
- **SOP runner 只結算一次並回收暫存檔**：一般與提權路徑都在 runner 寫入或 `spawn()` 同步失敗時拒絕任務並清除暫存目錄；`error`、`close` 與逾時後的 close 共用單一結算出口，後到事件不會重複清除 timer 或刪除暫存檔。一般路徑逾時仍沿用既有程序樹終止流程；提權結果檔讀取失敗也會明確拒絕，而不是讓例外卡住非同步回呼。一般 stdout／stderr 的非同步日誌 observer 若拋錯，不會逸出 stream callback 或中斷 runner；完整輸出仍會累積，500 ms 節流也照常推進。
- **遠端狀態輪詢不會被晚回覆寫**：每次輪詢以請求序號排序，只有最新啟動的回應可以更新游標、profile、session 與相關畫面；舊的完整回應或 `unchanged` 都不會倒退狀態或觸發斷線、分頁與 Chalkboard 副作用。後端重啟後較低的版本號仍可正常套用，不會被誤判為舊回應。Chalkboard 追蹤資料只在最新完整狀態確認 session 已被刪除時回收；失敗、`unchanged` 與晚回回應都不會誤清其他 session 的圖片去重或忙碌佇列。
- **LLM 狀態輪詢不會被晚回覆寫**：只有最新啟動的 `/api/llm/status` 回應可以更新狀態燈、模型徽章與相關副作用。舊 ready 不會復活較新的失敗狀態，也不會刪除失敗時仍需要的 Ollama／模型 bootstrap 任務；舊錯誤則不會壓掉較新的就緒狀態。相同狀態仍不重寫 DOM，循序輪詢行為不變。
- **側邊欄載入不會被晚回覆寫**：推薦、SOP 與 Skill 各自以請求序號排序，只有該清單最新啟動的回應可以更新資料、簽章與畫面；舊回應不會移除較新載入的項目，最新失敗也會擋住較早成功，過期錯誤不會再干擾較新結果。三份清單互不壓制，相同內容仍不重建卡片。
- **備份與還原可重複執行**：使用非破壞性複製，不以 `/MIR` 刪除目的地額外檔案；完成後逐檔檢查相對路徑與大小。這兩支 SOP 不提供「解除安裝」來刪除備份或還原資料。
- **任務資料有基本保護**：任務 ID 使用 UUID，清單以暫存檔加 rename 寫入；執行中的任務不可刪除，也不可在此時整批匯入覆寫。有其他任務執行中時，可以移除待執行、成功或失敗的任務；只要任一任務在執行，就不允許整批清空。若任務剛切為執行中但第一次存檔就失敗，會還原原本狀態、進度、記錄與完成時間並釋放執行鎖；磁碟恢復後可直接重試同一任務。

> 目前仍屬 preview：UAC 提權後的 process-tree timeout、雙機 Chalkboard 亂序 / 重連、Vision Model、提前結束的專用工作流是否納入共用預算、Playwright 導覽中的中止，以及最新建置的乾淨 Windows EXE，仍需各自實機驗收或後續修正，不能只看單元測試就視為全部通過。

---

## 環境需求

| 項目 | 需求 |
|------|------|
| OS | Windows 10 / 11 |
| Node.js | 18 以上 |
| Ollama | 選用，若要使用本地 LLM 對話 |
| 權限 | 部分 SOP 需要系統管理員權限，會觸發 UAC |

> 若只使用推薦清單與待辦管理，不一定需要先安裝 Ollama。

---

## 快速開始

如果你只想快速體驗，優先走 Releases 下載安裝版：

1. 到 GitHub Releases 下載最新的 Windows `setup.exe`。
2. 直接執行安裝檔完成 setup。
3. 雙擊 `Visual Agent` 執行檔即可。
4. 首次啟動會自動完成環境檢查與初始化。

如果你要從原始碼跑：

### 1. 複製專案

```bash
git clone https://github.com/anomixer/visual-agent.git
cd visual-agent
```

### 2. 安裝相依套件

```powershell
npm install
```

若 PowerShell 擋下 script execution：

```powershell
powershell -ExecutionPolicy Bypass -Command "npm install"
```

若 `npm audit` 或 `npm install` 出現 `ENOTCACHED` / `only-if-cached`：

```powershell
setx npm_config_offline false
```

### 3. 啟動開發伺服器

```powershell
npm start
```

### 4. 開啟介面

```text
http://localhost:3210
```

---

## 介面說明

第一次進入後，先看這幾個地方：

- 右下角可以切換語言。
- 右上角可以設定 AI 供應商與模型。
- 設定完成後，就可以在右側 AI 交談窗直接和 AI 對話。
- 中間的 Chalkboard 可以塗鴉、貼照片，讓 AI 辨識內容。
- 需要 Browser 查詢時，點 `檢視 -> Browser -> 安裝`。
- 需要安裝或維護電腦時，看左邊的推薦清單與 SOP 清單；按 `+` 可加入任務清單，按 `Play` 可直接執行。
- 需要和朋友互連時，先點右上角遠端 AI，再輸入對方 IP 位置即可連線。
- 連線後可 tag 自己或對方的 AI，請它幫忙或回話。
- 還有很多有趣功能，歡迎自行摸索。

---

## AI 對話與 Provider

### 本機 Ollama

系統可自動偵測 Ollama 是否存在，若缺少則可透過內建 SOP 安裝，並下載預設模型 `gemma4:e2b-it-qat`。當 UI 顯示 `AI 就緒` 時，就可以直接在右側對話區輸入需求。

### 其他 Provider

- OpenAI、Groq、DeepSeek、Mistral、Together AI、Gemini 走 OpenAI-compatible 流程。
- Gemini 可使用 Google 的 OpenAI-compatible 入口。
- Anthropic Claude 使用原生認證與原生 `/v1/messages`。
- Customer Provider 支援 API Key 與 OAuth 2.0 Client Credentials。

### Browser Runtime

- Browser tab 使用 Playwright Chromium。
- Browser runtime ready 狀態由 `/api/meta.browserExecutable` 驗證，接受 Playwright cache 內的 `chrome-headless-shell.exe` 或 `chrome.exe`。
- 若第一次啟動顯示 Browser 不可用，請執行 `install-playwright-chromium` SOP 補裝。
- 這樣可避免把 Chromium 綁進 MSI / EXE，安裝包會維持較小。
- 快照每 2 秒輪詢一次，但不會重疊：上一輪未回來就跳過，導覽 / 上一頁 / 重新載入期間暫停輪詢；只有使用者操作會推進序號，晚到的舊畫面不會覆蓋較新的導覽結果。
- 畫面與上次相同時，`/api/browser/session/snapshot?since=<snapshotHash>` 只回 `unchanged: true` 與雜湊，不重送數 MB 的 base64 圖片。伺服器每次輪詢仍會實際截圖，因此極長頁面的截圖耗時並未減少。
- 在 Browser 啟動期間按 Stop，會作廢尚未完成的 launch／context／page 建立，並關閉晚建立的資源；Stop 清理期間再次啟動會等待清理並建立新 session，不會殘留舊瀏覽器或誤關新 session。

### 委派本機 coding CLI（`!cli`）

Visual Agent 不是 coding agent，也不內嵌模型；它可以把明確的工作交給你已經安裝、已經登入的 coding CLI，在授權的資料夾內執行，再把輸出摘要與 `git status` 差異回報給你。這條路徑不經 LLM、不載入 SOP，是 `/api/chat` 的確定性前門：指令一定被直接解析，不會被模型改寫。

只有 `claude`（Claude Code）與 `codex`（Codex CLI）可以委派。`gemini`、`qwen`、`copilot` 只會被偵測並列出原因：它們的提示必須經 npm `.cmd` shim 以 argv 傳遞，無法安全引號化；`opencode` 的修改能力取決於它自己的 `opencode.jsonc`，不在本專案的授權範圍。

在右側對話區直接輸入：

| 指令 | 作用 |
| --- | --- |
| `!cli` / `!cli status` | 顯示偵測結果、已設定的工作區與代理 |
| `!cli set workspace <絕對路徑>` | 設定授權工作區（必須是既有的絕對資料夾） |
| `!cli set agent claude\|codex` | 指定要委派的 CLI；只有一個已偵測到時會自動選用 |
| `!cli run <指示>` | 以唯讀模式委派 |
| `!cli edit <指示>` | 允許該 CLI 修改工作區，只有你本人輸入才會開啟 |
| `!cli <指示>` | 等同唯讀委派 |

安全邊界：

- 工作區必須是既有的絕對資料夾；UNC 路徑、磁碟根目錄，以及位於 `SystemRoot`、`Program Files`、`Program Files (x86)`、`ProgramData`、`APPDATA`、`LOCALAPPDATA` 之下的路徑一律拒絕。保護清單會先於存在性檢查，錯誤原因也一併回覆。
- 提示一律經 stdin 傳入（`claude -p --output-format json`、`codex exec - --json --sandbox read-only|workspace-write`）。argv 只含固定參數，Windows 的 `.cmd` / `.bat` 以 `cmd.exe /d /s /c "<路徑>" <固定參數>` 啟動，你的文字永遠不會進入 cmd.exe。
- 不提供任何繞過權限的旗標（`--dangerously-bypass-approvals-and-sandbox`、`--yolo`、`--auto`、`--allow-all` 等）。修改模式只在明確要求時開啟。
- 每次呼叫上限 15 分鐘；逾時、或聊天按 Stop，都會以 `taskkill /PID <pid> /T /F` 結束整個程序樹。stdout 上限 256 KiB、stderr 64 KiB，對話回覆只截取 4000 字元。
- 結束後執行 `git status --porcelain`，只回報相對執行前新增的變更行；不是 git repo 時會明確標示未檢查。
- 設定存於 `%APPDATA%\visual-agent\coding-delegate.json`，預設關閉，採 temp + rename 原子寫入；`GET /api/coding/agents` 可取得 6 支 CLI 的偵測結果與目前設定。
- 模型也能提出 `[ACTION:DELEGATE_CODE ...]`，但與其他系統變更動作一樣必須先經你確認才會執行；`!cli` 仍是主要的確定性入口。

已知限制：工作區驗證不做 `realpathSync`，symlink / junction 仍可能繞過保護清單；目前沒有工作區選擇器或 App 內說明，只能用 `!cli set workspace` 設定；委派尚未以真實 CLI 做端到端驗收。

---

## 打包為 EXE

開發者可直接執行 [build.bat](./build.bat)：

```cmd
build.bat
```

此腳本會安裝所需環境並建置 Tauri 桌面版。產物位於：

```text
src-tauri\target\release\bundle\nsis\
```

- Tauri bundle 版本採曆年後兩碼（2026 → `26.11.30`、2027 → `27.x`），確保 WiX / MSI 可接受（`major ≤ 255`）；`package.json` 仍保留完整版本 `2026.11.30`，App 內顯示版本經 `/api/meta` 取自 `package.json`，`src-tauri/Cargo.toml` 維持 `0.1.0`。安裝檔名為 `Visual Agent_26.11.30_x64_en-US.msi` 與 `Visual Agent_26.11.30_x64-setup.exe`，並啟用相容現有 inline 資源的漸進式 CSP。
- Node sidecar 的 `pkg.assets` 包含 SOP、Skills、Plugins 與 public 檔案；Chromium 仍不綁進安裝包。
- 修改發佈設定後，仍應重新建置並在乾淨 Windows 驗收，不能只以 `npm test` 代表 EXE 已通過。

### 瀏覽器插件安裝

- 當「瀏覽器」標籤顯示「瀏覽器不可用」時，按一下按鈕即可執行 install-playwright-chromium 單操作程式。
- 在安裝 Chromium 之前，「瀏覽器」標籤會隱藏在中間區域，僅在安裝完成後才會顯示。
- 安裝完成後，應用程式只會接受 `%APPDATA%\visual-agent\playwright-browsers` 內的 Visual Agent 自管瀏覽器 runtime，然後自動顯示「瀏覽器」標籤。這可避免誤判系統全域 Playwright cache（例如 `%LOCALAPPDATA%\ms-playwright`）裡的瀏覽器。


---

## 內建 SOP

| SOP | 說明 | 需要管理員 |
|-----|------|-----------|
| `install-ollama` | 靜默下載安裝 Ollama | 是 |
| `pull-llm-model` | 下載預設 LLM 模型 | 否 |
| `install-chrome` | 靜默安裝最新版 Google Chrome | 是 |
| `remove-copilot` | 停用並移除 Windows Copilot | 是 |
| `backup-system` | 建立 Windows 系統還原點 | 是 |
| `backup-user-files` | 備份使用者檔案 | 是 |
| `restore-user-files` | 還原使用者檔案 | 是 |
| `install-office` | 透過 Winget 安裝 LibreOffice | 是 |
| `install-steam` | 靜默安裝 Steam | 是 |
| `install-winhance` | 安裝 WinHance Windows optimization utility | 是 |
| `check-drivers` | 觸發 Windows Update 與驅動掃描 | 是 |
| `install-language-en-us` | 安裝英文語言包並保留既有語言清單 | 是 |
| `install-language-zh-tw` | 安裝繁體中文語言包並保留既有語言清單 | 是 |
| `install-language-zh-cn` | 安裝簡體中文語言包並保留既有語言清單 | 是 |
| `install-language-ja` | 安裝日文語言包並保留既有語言清單 | 是 |

---

## 檔案格式規格

- `skills/<slug>/SKILL.md`
  第一行固定為 `---`，然後 `name: <slug>` ，遵循 [agentskills.io](https://agentskills.io) 格式製作
  `metadata:` 底下的巢狀 `tags` 與 `category` 會被解析（`tags` 接受 `["a", "b"]`、逗號或空白分隔關鍵字），並決定側邊欄的標籤徽章、category 細分與搜尋範圍；`source`（`visual-agent` / `hermes-agent`）由 `/api/skills` 一併回傳，決定「Visual Agent × 18」與「來自 Hermes Agent × 19」兩個來源群組。沒有 `category` 的 skill 會落在預設的 `Skills` 群組。分類標題、來源標題與 Hermes 徽章說明都隨介面語系翻譯，搜尋框也可以直接輸入分類名（例如「物聯網」「開發」）。AI 對話的按需檢索另會把固定的中文意圖映射到英文文件詞彙，例如「印表機」「備份還原」「辦公室 Excel 公式」，同時保留原文、英文查詢行為與檢索數量上限；未收錄的意圖不會被任意翻譯。
- `sops/<slug>/SOP.md`
  第一行固定為 `# Visual Agent SOP File v1`
- `exps/exp-yyyymmdd.md`
  第一行固定為 `# Visual Agent Experience Log - yyyymmdd`
- `plugins/*.js`
  第一行固定為 `// Visual Agent Plugin File v1`

---

## 自訂 SOP

將 `SOP.md` 放進開發目錄 `sops/<slug>/`，或執行時目錄 `%APPDATA%\visual-agent\sops\<slug>\`。格式範例：

````markdown
# Visual Agent SOP File v1

1. 基本資訊 (Metadata)
ID: my_sop_id
名稱: 我的自訂 SOP
分類: 工具
風險等級: 低

2. 需求環境 (Prerequisites)
OS: Windows 10 / 11
權限: 一般使用者
網路: 否

3. 執行流程 (Execution Steps)

第一階段：環境檢測 (Check)
指令 (PowerShell):
```powershell
$false
```

第二階段：安裝 (Install)
指令 (PowerShell):
```powershell
Write-Host "正在執行..."
```

第三階段：驗證 (Verify)
指令 (PowerShell):
```powershell
$true
```
````

重新整理頁面後，系統會重新掃描並載入新的 SOP。

---

## winget 商店推薦

當使用者詢問推薦軟體，而現有 SOP 沒有直接對應項目時，AI 現在會先查詢 winget 商店候選軟體，再列出推薦名稱。

- 若使用者只想看推薦，AI 會直接回推薦清單
- 若使用者指定某一套軟體，AI 可直接產生對應 SOP
- 新產生的 SOP 會寫入 `%APPDATA%\visual-agent\sops\`
- 產生完成後，左側 `SOP 清單` 會自動刷新

### Microsoft Store / UWP

- 若使用者明確提到 `Microsoft Store`、`UWP`、`商店版`，AI 會優先改用 `msstore` 來源搜尋
- 可依結果建立對應 SOP，安裝與解除安裝會走 `winget --source msstore`

### GitHub Releases

- 若使用者明確要找 `GitHub` 上的 Windows App，AI 會搜尋 repository 與 release assets
- 只會挑有明確 Windows `.exe` / `.msi` / `.zip` release asset 的候選
- 若建立 SOP，預設產生的是「下載型 SOP」：下載到 `Downloads\Visual Agent Downloads`，並支援驗證與移除下載檔

---

## 專案結構

```text
visual-agent/
├── public/
│   ├── index.html
│   ├── style.css
│   ├── app.js
│   └── ui-security.js
├── src/
│   ├── agent/
│   │   ├── actions.js
│   │   ├── consent.js
│   │   ├── loop-budget.js
│   │   ├── prompts.js
│   │   └── sop-templates.js
│   ├── llm/
│   │   └── protocol.js
│   ├── debug-log.js
│   ├── index.js
│   ├── llm.js
│   ├── local-api-security.js
│   ├── native-dialogs.js
│   ├── oauth-token-cache.js
│   ├── pure.js
│   ├── remote-agent.js
│   ├── safe-fetch.js
│   ├── server.js
│   ├── sop-executor.js
│   ├── sop-parser.js
│   └── system.js
├── plugins/
│   ├── hardware-info.js
│   └── temperature-monitor.js
├── skills/
│   ├── [Visual Agent 原生 × 18]
│   │   ├── app-install-and-repair/SKILL.md
│   │   ├── backup-restore/SKILL.md
│   │   ├── browser-research-and-edit/SKILL.md
│   │   ├── desktop-agent/SKILL.md
│   │   ├── developer-tools-assistant/SKILL.md
│   │   ├── game-research/SKILL.md
│   │   ├── github-releases/SKILL.md
│   │   ├── manager/SKILL.md
│   │   ├── media-editing-assistant/SKILL.md
│   │   ├── microsoft-store/SKILL.md
│   │   ├── office-excel-assistant/SKILL.md
│   │   ├── ollama/SKILL.md
│   │   ├── photoshop-workflow/SKILL.md
│   │   ├── virtualization-sandbox/SKILL.md
│   │   ├── windows-network-troubleshoot/SKILL.md
│   │   ├── windows-printer-troubleshoot/SKILL.md
│   │   ├── windows-storage-recovery/SKILL.md
│   │   └── winget-store/SKILL.md
│   └── [From Hermes Agent × 19]
│       ├── hermes-apple/SKILL.md
│       ├── hermes-autonomous-ai-agents/SKILL.md
│       ├── hermes-creative/SKILL.md
│       ├── hermes-data-science/SKILL.md
│       ├── hermes-devops/SKILL.md
│       ├── hermes-dogfood/SKILL.md
│       ├── hermes-email/SKILL.md
│       ├── hermes-github/SKILL.md
│       ├── hermes-index-cache/SKILL.md
│       ├── hermes-media/SKILL.md
│       ├── hermes-mlops/SKILL.md
│       ├── hermes-note-taking/SKILL.md
│       ├── hermes-productivity/SKILL.md
│       ├── hermes-red-teaming/SKILL.md
│       ├── hermes-research/SKILL.md
│       ├── hermes-smart-home/SKILL.md
│       ├── hermes-social-media/SKILL.md
│       ├── hermes-software-development/SKILL.md
│       └── hermes-yuanbao/SKILL.md
├── sops/
│   ├── backup-system/SOP.md
│   ├── backup-user-files/SOP.md
│   ├── check-drivers/SOP.md
│   ├── install-chrome/SOP.md
│   ├── install-language-en-us/SOP.md
│   ├── install-language-ja/SOP.md
│   ├── install-language-zh-cn/SOP.md
│   ├── install-language-zh-tw/SOP.md
│   ├── install-office/SOP.md
│   ├── install-ollama/SOP.md
│   ├── install-playwright-chromium/SOP.md
│   ├── install-steam/SOP.md
│   ├── pull-llm-model/SOP.md
│   ├── remove-copilot/SOP.md
│   └── restore-user-files/SOP.md
├── src-tauri/
├── agents.md
├── spec.md
├── build.bat
├── package.json
└── verify-remove-copilot.ps1
```

---

## 開發日誌

完整版本歷程與開發紀錄已集中整理於 [agents.md](agents.md)。README 保留安裝、使用與專案結構說明，避免主文件被 history log 稀釋。

---

## 常見問題

**Q: PowerShell 顯示 `scripts is disabled`？**

```powershell
powershell -ExecutionPolicy Bypass -Command "npm install"
powershell -ExecutionPolicy Bypass -Command "npm run start"
```

**Q: 為什麼有些 SOP 會跳出 UAC 視窗？**
因為這些 SOP 需要系統管理員權限。現在 install 階段會自動走共用提權流程，若使用者取消 UAC，任務會直接失敗。一般與提權 runner 都會在啟動失敗、逾時或結束時清理暫存資源，並且只結算一次；提權結果檔讀取失敗也會明確結束任務。一般 stdout／stderr 的非同步日誌 observer 拋錯時只會被隔離，不會中斷輸出或後續結算。UAC 後整棵 process tree 的終止仍須在實機驗收。

**Q: 新增 SOP 後沒有出現？**
確認檔案放在 `sops/<slug>/SOP.md` 或 `%APPDATA%\visual-agent\sops\<slug>\SOP.md`，再重新整理頁面。

**Q: AI 指示燈是紅色或黃色？**
通常代表 Ollama 尚未安裝、未啟動，或模型尚未下載完成。

**Q: AI 看不懂附上的 Chalkboard 圖？**
Chalkboard 附件會以裁切後 PNG 傳送；目前文字模型不支援辨識時，系統會直接告知「圖片已收到」。請在設定選擇支援圖片的 Vision Model，再重新送出；若仍失敗，請補上關鍵文字或改用較清楚的字跡/截圖。

**Q: `npm start` 立刻回到 prompt？**
通常是 `3210` 或 `19168` 已被另一個 Visual Agent 行程佔用。新版啟動時會顯示佔用 PID。請先關閉舊行程，或直接使用已在跑的 `http://localhost:3210`。

**Q: 加入或刪除任務失敗，工作日誌顯示 ENOSPC / EPERM？**
代表 `%APPDATA%\visual-agent\tasks.json` 寫不進去：磁碟已滿（ENOSPC），或檔案被設為唯讀、被其他程式鎖住（EPERM）。寫檔失敗時任務不會被加入／刪除，畫面與磁碟保持一致，不會出現重啟後就消失的幽靈任務。請清出磁碟空間或解除唯讀／鎖定後重試。所有 API 錯誤（包含打錯的端點）都會以 JSON 回報真正原因，不會只留下「Unexpected token '<'」。

**Q: 儲存 AI 引擎設定後出現「儲存失敗：EISDIR / EPERM / ENOSPC」？**
代表 `%APPDATA%\visual-agent\config.json` 寫不進去：磁碟已滿、檔案被設為唯讀或被其他程式鎖住，或該路徑被同名目錄佔住。設定沒有落地時不會套用到記憶體，設定視窗會保持開啟並顯示真正原因，不會假裝儲存成功後在重啟時弄丟你的 Provider 與 API Key。排除原因後直接重按「儲存並刷新」即可。從模型選單切換模型失敗時，工作日誌會留下「模型切換失敗」與原因；在對話中請 AI 切換模型而存檔失敗時，AI 會直接說明原因，不會中斷整段回覆。

設定檔採「先寫暫存檔再置換」：寫到一半被中斷（行程被砍、磁碟滿、斷電）時，既有的 `config.json` 不會被截斷或毀損，舊設定與 API Key 仍然完好，排除原因後重存即可。若行程被強制結束而留下 `config.json.<pid>.tmp`，下次啟動會只清理「檔名完全符合且 PID 已不存在」的暫存檔；`tasks.json` 與 `remote-profile.json` 也套用相同規則。PID 仍活著、無法確認狀態或其他格式的 `.tmp` 都會保留，避免誤刪其他行程正在使用的檔案，不影響下一次儲存。

**Q: SOP 清單、推薦清單或 AI 對話整批失敗／看不到任何 SOP？**
載入 SOP 目錄時會逐檔解析 `sops/<slug>/SOP.md`。若某支 `SOP.md` 實際是目錄、被鎖定或權限不足而無法讀取，系統會啟動 log 留下 `[SOP] Skipped unreadable SOP file` 警告並跳過該檔，其餘健康 SOP 仍正常列出與執行，推薦、建立任務與聊天都不受影響。請檢查 log 指名的 SOP 檔是否被同名目錄佔住或權限異常後修正；缺少整個 SOP 目錄仍會明確報錯，不會降級成空清單。

**Q: 要怎麼回報問題？**
點標題列「說明 → 診斷資訊」，複製診斷摘要，連同操作步驟與 debug log 末段一起附上。

**Q: 本 app 的 API 能被同一網路或惡意網頁直接存取嗎？**
同一網路的其他裝置不能連到只綁 `127.0.0.1` 的 HTTP API；本機惡意網頁還會被 Host / Origin 檢查與 per-process token 阻擋。遠端雙機協作走獨立的點對點 TCP 協定（需雙方同意連線），不經由這個 API。

**Q: AI（含遠端 AI）回傳的內容會不會執行網頁指令？**
顯示前會經共同 `DOMPurify` 安全出口，剝除 event handler、script 與危險 URI；若淨化元件缺件或失敗，會退回 escaped text，而不是直接插入原始 HTML。

**Q: 開發時怎麼跑測試與依賴稽核？**
`npm test` 會執行全部自研 JS 語法檢查、`test/*.test.js` 單元 / Windows 行為測試，以及 server 冒煙（`/api/meta`、`/api/diagnostics`、token 與跨來源拒絕）。冒煙 server 使用暫存的隔離 `APPDATA` / `LOCALAPPDATA`，結束後自動刪除，不會動到你真實的設定、任務清單或 `debug.log`。`npm audit --omit=dev` 檢查正式環境依賴。這些測試不取代 UAC、雙機、Vision 或乾淨 EXE 實機驗收。

---

## Contribute

歡迎大家一起 contribute 想法、修正與新功能提案。

這個專案本來就偏實驗性，很多設計都是在做新的協作方式與互動模式，例如：

- 雙人協作 / Double Agent Mode
- Chalkboard 協作
- SOP / Skills 的自動化流程
- 即時查詢、Agent Loop、Browser Use
- 各種你覺得更順手、更好玩的 UI / workflow

如果你有更好的做法，歡迎直接開 issue、提 PR，或先丟想法討論。我們很歡迎把這個專案一起往更有趣、更實用的方向推進。

---

## 開發說明

- 開發日誌請見 [agents.md](./agents.md)。
- 產品規格請見 [spec.md](./spec.md)。
- 目前套件版本：`2026.11.30`。
