/**
 * Visual Agent — Frontend Application (VS Code Layout)
 *
 * 功能：
 *  - 三欄可拖拉 resize（sidebar / center / chat / log）
 *  - 工作清單 CRUD + 執行
 *  - 推薦清單 + 一鍵執行
 *  - AI 對話（LLM + fallback）
 *  - 執行日誌串流
 *  - 深淺色主題切換
 *  - 匯入 / 匯出任務
 */

'use strict';

const API = 'http://localhost:3210';
const { normalizeImageDataUrl, sanitizeMarkdownHtml: sanitizeHtml } = window.VisualAgentUiSecurity;

// ── State ─────────────────────────────────────────────────────────
let todoList = [];
let todoRequestSeq = 0;
let todoStateGeneration = 0;
let recommendList = [];
let sopsList = [];
let skillsList = [];
let pollingInterval = null;
let chatAbortController = null;
let localChatAbortController = null;
let remoteChatAbortController = null;
let localChatRequestContext = null;
let localThinkingId = '';
let remoteThinkingId = '';
let isSidebarCollapsed = false;
let isChatCollapsed = false;
let isLogCollapsed = false;
let isRecording = false;
let recognition = null;
let currentLogIndex = 0;
let recSearchQuery = '';
let hardwareInterval = null;
let knownTaskStatuses = new Map();
let activeSidebarTab = 'recommend';
let activeBottomTab = 'logs';
let isChalkboardAttachmentEnabled = localStorage.getItem('chat_attach_chalkboard') === 'true';
let expsEntries = [];
let lastExpsRenderSignature = '';
let lastTodoRenderSignature = '';
let expSearchQuery = '';
let expSopFilter = '';
let currentLocale = localStorage.getItem('ui_locale') || 'zh-TW';
let activeChatMode = 'local';
let remoteProfile = null;
let remoteProfileDirty = false;
let remoteState = { sessions: [], pendingApprovals: [], localIps: [], port: 19168 };
let lastRemoteStateTick = 0;
let remoteStateRequestSeq = 0;
let selectedRemoteSessionId = localStorage.getItem('selected_remote_session_id') || '';

let remoteStateInterval = null;
let pendingRemoteRequestId = '';
let localChatSessions = [];
let selectedLocalChatSessionId = localStorage.getItem('selected_local_chat_session_id') || '';
let mentionCandidates = [];
let activeMentionIndex = 0;
let remotePendingRoles = { local: false, remote: false };
let browserInstallQueued = false;
const monitoredBrowserInstallTaskIds = new Set();
let remoteToolbarCollapsed = localStorage.getItem('remote_toolbar_collapsed') === '1';
let chalkboardHintTimer = null;
let chalkboardHintClickDismissHandler = null;
let suppressRemoteChalkboardSync = false;
let remoteChalkboardSyncTimer = null;
let remoteChalkboardApplyTimer = null;
let queuedRemoteChalkboardMessage = null;
let remoteChalkboardLoadToken = 0;
const loadingRemoteChalkboardMessageIds = new Map();
const appliedRemoteChalkboardMessageIds = new Map();
const appliedRemoteChalkboardRevisions = new Map();
const remoteChalkboardLoadTokens = new Map();
const appliedRemoteDraftMessageIds = new Set();
const handledRemoteAiActionMessageIds = new Set(loadHandledRemoteDirectiveIds());
const recentRemoteDirectiveExecutions = new Map();
const remoteSessionsOpenedOnChalkboard = new Set();
const notifiedRemoteDisconnectSessionIds = new Set();
const REMOTE_DIRECTIVE_DEDUP_WINDOW_MS = 8000;
let lastRemoteRenderSignature = '';
let lastRemoteSessionListSignature = '';
let lastRecommendSignature = '';
let lastSopSignature = '';
let lastSkillSignature = '';
// 側邊欄載入可重疊；三份清單各自只接受最新啟動的回應。
let recommendRequestSeq = 0;
let sopRequestSeq = 0;
let skillRequestSeq = 0;
let lastLLMStatusSignature = '';
let llmStatusRequestSeq = 0;

// Tab State
let activeTab = 'chalkboard';
let openTabs = ['chalkboard', 'hardware']; // Browser tab appears after Chromium is installed
let browserTabState = {
    started: false,
    currentUrl: '',
    snapshotTimer: null,
    snapshotHash: '',
    snapshotSeq: 0,
    snapshotInFlight: false,
    snapshotActionsInFlight: 0,
};
let browserRuntimeReady = false;

// ── DOM ───────────────────────────────────────────────────────────
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// Panel refs
const sidebar = $('#sidebar');
const recommendListContainer = $('#recommendListContainer');
const sopListContainer = $('#sopListContainer');
const skillListContainer = $('#skillListContainer');
const sidebarTabs = $('#sidebarTabs');
const chatCol = document.querySelector('.chat-col');
const logPanel = $('#logPanel');
const logBody = $('#logBody');
const expsBody = $('#expsBody');
const todoContainer = $('#todoListContainer');
const todoEmpty = $('#todoEmpty');
const todoCount = $('#todoCount');
const recCount = $('#recCount');
const sopCount = $('#sopCount');
const skillCount = $('#skillCount');
const logEntries = $('#logEntries');
const expEntries = $('#expEntries');
const expSearchInput = $('#expSearchInput');
const expSopFilterSelect = $('#expSopFilter');
const btnExpsExport = $('#btnExpsExport');
const statusVersion = $('#statusVersion');
const btnLang = $('#btnLang');
const chatMessages = $('#chatMessages');
const remoteChatMessages = $('#remoteChatMessages');
const chatInput = $('#chatInput');
const mentionMenu = $('#mentionMenu');
const btnSend = $('#btnSend');
const btnMic = $('#btnMic');
const btnChalkAttach = $('#btnChalkAttach');
const btnNewLocalSession = $('#btnNewLocalSession');
const btnClearChat = $('#btnClearChat');
const chatModeTabs = $('#chatModeTabs');
const localChatTabs = $('#localChatTabs');
const localChatPane = $('#localChatPane');
const remoteChatPane = $('#remoteChatPane');
const remoteSessionStatus = $('#remoteSessionStatus');
const remoteHostInput = $('#remoteHostInput');
const remoteAgentNameInput = $('#remoteAgentNameInput');
const remoteUserNameInput = $('#remoteUserNameInput');
const remoteSessionSelect = $('#remoteSessionSelect');
const remoteSendMode = $('#remoteSendMode');
const remoteChatHint = $('#remoteChatHint');
const remoteSessionQuickList = $('#remoteSessionQuickList');
const remoteChatToolbar = $('#remoteChatToolbar');
const btnRemoteToolbarToggle = $('#btnRemoteToolbarToggle');
const remoteToolbarBody = $('#remoteToolbarBody');
const btnRemoteConnect = $('#btnRemoteConnect');
const btnSaveRemoteProfile = $('#btnSaveRemoteProfile');
const btnShareScreen = $('#btnShareScreen');
const btnRemoteAttachFile = $('#btnRemoteAttachFile');
const remoteFileInput = $('#remoteFileInput');
const btnDisconnectRemote = $('#btnDisconnectRemote');
const recSearchInput = $('#recSearchInput');
const btnTheme = $('#btnTheme');
const btnExport = $('#btnExport');
const GITHUB_REPO_URL = 'https://github.com/anomixer/visual-agent';
const btnImport = $('#btnImport');
const importFileInput = $('#importFileInput');
const btnToggleSidebar = $('#btnToggleSidebar');
const btnTogglePanel = $('#btnTogglePanel');
const btnToggleChat = $('#btnToggleChat');
const btnToggleLog = $('#btnToggleLog');
const modalOverlay = $('#modalOverlay');
const modalTitle = $('#modalTitle');
const modalBody = $('#modalBody');
const btnCloseModal = $('#btnCloseModal');
let activeDetailModal = null;
const chalkboardCanvas = $('#chalkboardCanvas');
const chalkboardSurface = $('#chalkboardSurface');
const chalkPlacementGuide = $('#chalkPlacementGuide');
const chalkSelectionBox = $('#chalkSelectionBox');
const chalkTextBox = $('#chalkTextBox');
const chalkTextBoxContent = $('#chalkTextBoxContent');
const chalkModeButtons = $$('.chalk-mode');
const chalkSizeButtons = $$('.chalk-size');
const chalkSaveButton = $('#chalkSaveButton');
const chalkClearButton = $('#chalkClearButton');
const chalkPagePrevButton = $('#chalkPagePrevButton');
const chalkPageNextButton = $('#chalkPageNextButton');
const chalkPageAddButton = $('#chalkPageAddButton');
const chalkPageIndicator = $('#chalkPageIndicator');
const chalkUndoButton = $('#chalkUndoButton');
const chalkRedoButton = $('#chalkRedoButton');
const chalkCopyButton = $('#chalkCopyButton');
const chalkCutButton = $('#chalkCutButton');
const chalkPasteButton = $('#chalkPasteButton');
const chalkUploadButton = $('#chalkUploadButton');
const chalkImageInput = $('#chalkImageInput');
const textToolOverlay = $('#textToolOverlay');
const btnCloseTextToolModal = $('#btnCloseTextToolModal');
const btnCancelTextTool = $('#btnCancelTextTool');
const btnApplyTextTool = $('#btnApplyTextTool');
const textToolContent = $('#textToolContent');
const textToolFontFamily = $('#textToolFontFamily');
const textToolFontStyle = $('#textToolFontStyle');
const textToolFontSize = $('#textToolFontSize');
const textToolColor = $('#textToolColor');
const textToolAlign = $('#textToolAlign');
const textToolBold = $('#textToolBold');
const textToolItalic = $('#textToolItalic');

// Provider Settings
const providerSettingsOverlay = $('#providerSettingsOverlay');
const btnCloseProviderModal = $('#btnCloseProviderModal');
const settingProvider = $('#settingProvider');
const settingBaseUrl = $('#settingBaseUrl');
const settingApiKey = $('#settingApiKey');
const authTypeGroup = $('#authTypeGroup');
const settingAuthType = $('#settingAuthType');
const apiKeyGroup = $('#apiKeyGroup');
const settingApiKey2 = $('#settingApiKey2');
const oauthFields = $('#oauthFields');
const settingTokenUrl = $('#settingTokenUrl');
const settingClientId = $('#settingClientId');
const settingClientSecret = $('#settingClientSecret');
const settingScope = $('#settingScope');
const settingAudience = $('#settingAudience');
const settingModelName = $('#settingModelName');
const settingModelSelect = $('#settingModelSelect');
const settingVisionModelName = $('#settingVisionModelName');
const settingVisionModelSelect = $('#settingVisionModelSelect');
const providerHelpTitle = $('#providerHelpTitle');
const providerHelpText = $('#providerHelpText');
const modelHelpText = $('#modelHelpText');
const visionModelHelpText = $('#visionModelHelpText');
const btnTestProviderSettings = $('#btnTestProviderSettings');
const btnSaveProviderSettings = $('#btnSaveProviderSettings');
const btnRefreshModels = $('#btnRefreshModels');
const remoteRequestOverlay = $('#remoteRequestOverlay');
const remoteRequestTitle = $('#remoteRequestTitle');
const remoteRequestSummary = $('#remoteRequestSummary');
const remoteRequestDetails = $('#remoteRequestDetails');
const remoteRequestTimeout = $('#remoteRequestTimeout');
const btnAcceptRemoteRequest = $('#btnAcceptRemoteRequest');
const btnRejectRemoteRequest = $('#btnRejectRemoteRequest');
const chalkboardFloatHint = $('#chalkboardFloatHint');
const browserBackBtn = $('#browserBackBtn');
const browserForwardBtn = $('#browserForwardBtn');
const browserReloadBtn = $('#browserReloadBtn');
const browserGoBtn = $('#browserGoBtn');
const browserOpenExternalBtn = $('#browserOpenExternalBtn');
const browserUrlInput = $('#browserUrlInput');
const browserStatusText = $('#browserStatusText');
const browserStatusAction = $('#browserStatusAction');
const browserPageTitle = $('#browserPageTitle');
const browserSnapshotImage = $('#browserSnapshotImage');
const browserEmptyState = $('#browserEmptyState');

const PROVIDER_DEFAULTS = {
    'OpenAI': 'https://api.openai.com/v1',
    'Anthropic Claude': 'https://api.anthropic.com/v1',
    'Google Gemini': 'https://generativelanguage.googleapis.com/v1beta/openai',
    'Mistral': 'https://api.mistral.ai/v1',
    'Groq': 'https://api.groq.com/openai/v1',
    'xAI（Grok）': 'https://api.x.ai/v1',
    'NVIDIA NIM': 'https://integrate.api.nvidia.com/v1',
    'Together AI': 'https://api.together.xyz/v1',
    'OpenRouter': 'https://openrouter.ai/api/v1',
    'Kilo Gateway': 'https://api.kilo.ai/api/gateway/',
    'Synthetic（Anthropic‑compatible）': 'https://api.synthetic.new/anthropic',
    'Moonshot AI（Kimi）': 'https://api.moonshot.ai/v1',
    'Vercel AI Gateway': 'https://gateway.ai.vercel.com/v1/',
    'Cloudflare AI Gateway': 'https://gateway.ai.cloudflare.com/v1/',
    'Ollama Cloud': 'https://ollama.com',
    'Ollama': 'http://127.0.0.1:11434/v1',
    'vLLM': 'http://127.0.0.1:8000/v1',
    'SGLang': 'http://127.0.0.1:30000/v1',
    'LM Studio': 'http://127.0.0.1:1234/v1',
    'Customer Provider': 'http://127.0.0.1:11434/v1'
};

const I18N = {
    'zh-TW': {
        localeLabel: '繁體中文',
        splash: {
            firstRun: '首次執行本程式，正設定環境中，請稍候...',
            starting: '啟動後端伺服器中，請稍候...',
        },
        titlebar: {
            file: '檔案',
            view: '檢視',
            help: '說明',
            diagnostics: '診斷資訊',
            about: '關於',
            aiReady: 'AI 就緒',
            modelNotReady: '模型未就緒',
            engineNotReady: 'AI 引擎未就緒',
            aiSettings: '設定 AI 引擎',
            toggleSidebar: '切換側邊欄 (Ctrl+B)',
            toggleLog: '切換任務日誌 (Ctrl+J)',
            toggleChat: '切換 AI 對話 (Ctrl+Alt+B)',
            refresh: 'Refresh 畫面',
            exit: '離開',
        },
        footer: {
            tasks: '{count} 個任務',
            switchTo: '切換成 English',
            importTasks: '匯入任務清單',
            exportTasks: '匯出任務清單',
        },
        tabs: {
            recommend: '💡 推薦清單',
            sops: '📚 SOP 清單',
            hardware: '硬體狀態',
            todolist: '工作清單',
            logs: '📝 任務日誌',
            emptyMessage: '等待任務執行...',
            exps: '🧠 經驗庫',
            aiChat: '💬 AI 對話',
            skills: '🧩 Skills',
            browser: '瀏覽器',
            chalkboard: 'Chalkboard',
        },
        hardware: {
            title: '🌡️ 系統硬體狀態',
            subtitle: '即時監控本機硬體健康與效能',
            cpu: '中央處理器 (CPU)',
            gpu: '圖形處理器 (GPU)',
            ram: '記憶體 (RAM)',
            disk: '主硬碟健康度',
            detecting: '偵測中...',
            scanning: '掃描中...',
            lastUpdate: '上次更新',
        },
        chalkboardWelcome: {
            title: '歡迎使用 Visual Agent Beta',
            body: '這裡可以快速啟動推薦工具與瀏覽器。請從左側推薦清單選擇工具，或是直接與 AI 對話。',
            warn: '⚠️ AI Agent 很強大，但也可能犯錯，導致系統有風險，敬請仔細查證並小心下指令。',
            hintTitle: '用粉筆直接畫',
            hintBody: '選一支粉筆，直接在黑板上塗寫，板擦可清空畫布。也可把想法畫出來給 AI 看。',
            kicker: '互動黑板',
        },
        browser: {
            installChromium: '安裝 Chromium',
            addedToTask: '已加入任務',
            installSopMissing: '找不到安裝 SOP',
            runningInstallSop: '正在執行 Playwright Chromium 安裝 SOP...',
            unavailablePrefix: 'Browser 無法使用：',
            runtimeReady: 'Browser runtime 已就緒：{browserExecutable}',
            runtimeNotDetected: '尚未偵測到 Browser runtime。搜尋路徑：{searchPaths}',
        },
        models: {
            noResult: '找不到相符的模型',
        },
        ui: {
            opened: '（已開啟）',
        },
        chat: {
            clear: '清除對話',
            mic: '語音輸入',
            attachChalkboard: '附上 Chalkboard',
            hint: 'Enter 送出 · Shift+Enter 換行',
            modelBadge: 'AI 模型',
            switchModel: '切換模型',
            placeholder: '告訴我你需要什麼... 例如「幫我移除 Copilot」',
            send: '送出',
            connectionError: '對話連線發生錯誤。',
            localSessionNew: '新增對話',
            localSessionDefault: '本機對話',
            pendingRowLocal: '本地 AI',
            pendingRowRemote: '遠端 AI',
            pendingIdle: '待命',
            pendingBusy: '思考中',
        },
        remote: {
            localTab: '💬 本機 AI',
            remoteTab: '遠端 AI',
            disconnected: '未連線',
            connecting: '連線中',
            connected: '已連線',
            pending: '等待允許',
            connect: '連線',
            saveProfile: '儲存名稱',
            disconnect: '中斷',
            disconnectConfirm: '確定要中斷目前遠端連線嗎？',
            deleteRemoteSessionConfirm: '確定要刪除此遠端對話 tab 嗎？',
            keepActiveRemoteSession: '目前連線中的遠端 tab 不能刪除，請先中斷連線。',
            shareScreen: '傳送畫面',
            attachFile: '附上檔案',
            connectionSettings: '連線設定',
            shareScreenConfirm: '對方將能查看你分享的畫面內容。\n\n注意：別分享機敏資訊。',
            hostPlaceholder: '輸入對方 IP，例如 192.168.1.88',
            agentPlaceholder: 'AI 名稱',
            userPlaceholder: '使用者名稱',
            waitingHint: '等待遠端連線。Port: 19168',
            acceptedHint: '您已接受對話。請開始聊天或支援',
            requestTitle: '遠端連線請求',
            requestSummary: '有另一台 Visual Agent 想要與您通訊',
            accept: '允許',
            reject: '拒絕',
            requestAccepted: '您已接受對話。請開始聊天或支援',
            profileSaved: '遠端身份設定已儲存',
            profileSaveFailed: '遠端身份儲存失敗：{error}',
            respondFailed: '回應連線邀請失敗：{error}',
            connectSuccess: '已送出連線請求，等待對方允許',
            connectFailed: '遠端連線失敗：{error}',
            invitationTimeout: '連線邀請已逾時。',
            invitationCancelled: '連線邀請已取消。',
            peerCancelledInvitation: '對方已取消連線邀請。',
            inviteCountdown: '剩餘 {seconds} 秒',
            bannedRemaining: '暫時無法連線，{seconds} 秒後解除限制。',
            noSession: '請先建立或選擇遠端連線',
            screenShared: '畫面已傳送給對方',
            screenFailed: '畫面傳送失敗：{error}',
            saveImage: '另存圖片',
            imageSaved: '共享畫面已儲存：{fileName}',
            modeUser: '以我發送',
            modeLocalAi: '以本機 AI 發送',
            remoteAiTarget: '遠端 AI',
            remoteUserTarget: '遠端使用者',
            connectDetails: '機器名稱：{machineName}\n使用者名稱：{userName}\nAI 名稱：{agentName}\nIP：{ip}\n說明：是否接受對方連線？接受後，你們雙方與 AI 對話就能互通有無。',
            peerDisconnected: '對方已斷線',
            fileAttached: '已附上檔案：{fileName}',
            fileTooLarge: '檔案太大，請選擇 256KB 以下文字檔',
        },
        exps: {
            detailsTitle: '經驗詳情',
            detailSource: '來源',
            detailUpdatedAt: '更新時間',
            searchPlaceholder: '搜尋經驗、關鍵字...',
            exportButton: '⬇ 匯出',
            exportTooltip: '匯出所有 exps 為 Markdown',
            emptyMessage: '尚未累積安裝經驗...',
            filter_all_sops: '所有 SOP',
            no_match: '找不到符合的經驗。',
            no_data: '尚未累積安裝經驗...',
            unnamed: '未命名經驗',
            noExpsToExport: '目前沒有可匯出的 exps',
            exportSuccess: 'exps 已匯出：{fileName}',
            exportCancelled: '已取消匯出 exps',
            exportFallback: '原生匯出 exps 失敗，已改用瀏覽器下載：{error}',
        },
        settings: {
            title: 'AI 引擎設定',
            provider: 'AI Provider',
            helpTitle: '快速設定',
            helpText: '選擇 AI 引擎後，系統會提示你需要 API Key、模型名稱，或本地服務網址。',
            baseUrl: '連線網址 (Base URL)',
            baseUrlPlaceholder: '例如: http://localhost:11434/v1',
            authType: '認證方式',
            authNone: '無認證',
            authApiKey: 'API Key',
            authOAuth: 'OAuth 2.0 Client Credentials',
            apiKey: 'API Key',
            apiKeyPlaceholder: 'Bearer Token / API Key',
            tokenUrl: 'Token URL',
            clientId: 'Client ID',
            clientSecret: 'Client Secret',
            scope: 'Scope',
            audience: 'Audience / Resource',
            modelName: '模型名稱 (Model Name)',
            modelNamePlaceholder: '例如: gemma4:e2b-it-qat',
            visionModel: 'Vision 多模態模型',
            visionModelPlaceholder: '留空則自動挑選可看圖模型',
            refresh: '🔄 刷新清單',
            modelHelp: '雲端模型通常需要手動填入 model 名稱，本地引擎可直接從清單選擇。',
            visionHelp: '用於讀取 Chalkboard 草圖、上傳圖片與其他多模態內容。留空時，系統會自動挑選同 Provider 的 vision 模型。',
            test: '測試模型',
            textToolTitle: '文字工具',
            save: '儲存並刷新',
            updated: 'AI 引擎設定已更新，正在重新啟動服務...',
            saveFailed: '儲存失敗：{error}',
        },
        llm: {
            modelSwitched: '模型已切換至: {modelName}',
            modelSwitchedChat: '我現在切換到 **{modelName}** 囉！隨時可以開始對話。',
            modelSwitchFailed: '模型切換失敗：{error}',
        },
        textTool: {
            title: '文字工具',
            content: '文字內容',
            contentPlaceholder: '輸入要放上黑板的文字',
            fontFamily: '字型',
            fontStyle: '字型風格',
            fontSize: '字級',
            color: '文字顏色',
            align: '對齊方式',
            bold: '粗體',
            italic: '斜體',
            usage: '使用方式',
            usageText: '按下「建立文字框」後，到黑板上點一下放出文字框，再拖曳移動或拉 8 個控制點縮放，點框外即可定稿。',
            cancel: '取消',
            apply: '建立文字框',
            fontOptions: {
                kaiti: '標楷體',
                jhenghei: '微軟正黑體',
                yahei: '黑體',
                mingliu: '細明體',
                arial: 'Arial',
                timesnewroman: 'Times New Roman',
                couriernew: 'Courier New',
            },
            styleOptions: {
                chalk: '粉筆手寫',
                board: '板書感',
                clean: '清晰無襯線',
                serif: '經典襯線',
                mono: '等寬打字',
            },
            alignOptions: {
                left: '靠左',
                center: '置中',
                right: '靠右',
            },
        },
        chalkboard: {
            exportSuccess: '黑板圖片已匯出：{fileName}',
            exportCancelled: '已取消匯出黑板圖片',
            exportFallback: '原生匯出圖片失敗，已改用瀏覽器下載：{error}',
            imageReadFailed: '讀取圖片檔失敗：{error}',
            imageLoadFailed: '圖片無法載入，請確認檔案是有效的圖片',
            tools: {
                eraser: '局部板擦',
                chalkWhite: '白粉筆',
                chalkRed: '紅粉筆',
                chalkYellow: '黃粉筆',
                chalkGreen: '綠粉筆',
                chalkBlue: '藍粉筆',
                sizeSmall: '細',
                sizeMedium: '中',
                sizeLarge: '粗',
                select: '選取',
                line: '直線',
                rect: '矩形',
                circle: '圓形',
                text: '文字',
                copy: '複製',
                cut: '剪下',
                paste: '貼上',
                clear: '刪除目前頁',
                clearConfirm: '確定刪除目前黑板頁嗎？',
                undo: 'Undo',
                upload: '上傳圖片',
                save: '存成圖片',
            },
        },
        ollama: {
            notDetected: '未偵測到 Ollama，自動加入安裝任務',
            installing: '未偵測到本地 AI 引擎（Ollama）。系統正自動為您安裝，請在出現提示時允許權限。',
            ready: 'Ollama 已就緒，自動加入模型下載任務',
            downloading: 'Ollama 已就緒，正在自動為您下載 gemma4:e2b-it-qat 語言模型，請稍候...',
        },
        status: {
            llmReady: '🟢 AI 就緒',
            modelNotReady: '🟡 模型未就緒',
            engineNotReady: '🔴 AI 未就緒',
        },
        tasks: {
            exportSuccess: '任務清單已匯出：{fileName}',
            exportSuccessChat: '任務清單已匯出成功。',
            exportCancelled: '已取消匯出任務清單',
            exportFallback: '原生匯出失敗，已改用瀏覽器下載：{error}',
            exportFailed: '匯出任務清單失敗：{error}',
            importSuccess: '任務清單已匯入',
            importFailed: '匯入失敗',
            importReadFailed: '讀取匯入檔失敗：{error}',
        },
        diagnostics: {
            title: '診斷資訊',
            loading: '正在收集診斷資訊...',
            failed: '診斷資訊讀取失敗：{error}',
            copy: '複製診斷摘要',
            copied: '診斷摘要已複製',
            app: '應用程式',
            version: '版本',
            pid: 'PID',
            node: 'Node',
            platform: '平台',
            executable: '執行檔',
            runtime: '執行環境',
            ports: '連接埠',
            httpPort: 'HTTP 3210',
            remotePort: 'Remote TCP 19168',
            browser: 'Browser Use',
            llm: 'AI 引擎',
            data: '資料狀態',
            provider: 'Provider',
            baseUrl: 'Base URL',
            model: '模型',
            available: '可用',
            modelReady: '模型就緒',
            error: '錯誤',
            playwrightModule: 'Playwright 模組',
            chromiumRuntime: 'Chromium runtime',
            searchPaths: '搜尋路徑',
            installSop: '安裝 SOP',
            appData: 'AppData',
            tasks: '任務',
            sops: 'SOP',
            skills: 'Skills',
            debugLog: 'Debug log 末段',
            ready: '就緒',
            missing: '缺失',
            ok: '正常',
            warning: '需處理',
            notListening: '未監聽',
            pending: '待處理',
            running: '執行中',
            empty: '（空白）',
        },
        todo: {
            emptyTitle: '目前沒有執行中的任務',
            emptyHint: '您可以從左側推薦清單或透過對話新增任務',
        },
        buttons: {
            collapse: '收起 ▼',
            execute: '執行',
            delete: '刪除',
            addedToTask: '已加入任務',
            installChromium: '安裝 Chromium',
        },
        task: {
            general: '一般',
            unnamedItem: '未命名項目',
            autoExecute: '自動執行：{title}',
            addActionTask: '加入{action}清單',
            addRunTask: '加入工作清單',
            runActionNow: '立即{action}',
            installCompleted: '{title} 安裝 / 執行完成',
            uninstallCompleted: '{title} 解除安裝完成',
            installSkipped: '{title} 已經存在，所以我幫你跳過了',
            uninstallSkipped: '{title} 對應的項目目前已不在系統中，所以我幫你跳過了',
            executionFailed: '{title} 執行失敗。你可以看一下下方任務日誌，我再幫你排除',
            startingProcess: '正在啟動「{title}」流程...',
            executionStarted: '「{title}」已開始執行！請查看下方進度與日誌...',
            startingSOPProcess: '正在啟動「{name}」的{action}流程...',
            exportCancelled: '已取消匯出任務清單',
            addedToList: '已加入{action}：{title}',
            addedSOPToList: '已加入{action} SOP：{name}',
            addFailed: '加入任務失敗',
            deleteFailed: '刪除任務失敗',
            startingAction: '開始{action}：{title}',
            startingSOPAction: '開始{action} SOP：{name}',
            detailStatus: '狀態',
            detailCategory: '分類',
            detailAction: '動作',
            detailSopId: 'SOP ID',
            detailCreatedAt: '建立時間',
            detailLogs: '執行記錄',
            detailNoSop: '（無）',
        },
        sidebar: {
            recommendLoading: '推薦清單載入中...',
            recommendEmpty: '找不到相符的項目',
            sopLoading: 'SOP 清單載入中...',
            skillLoading: 'Skills 清單載入中...',
            sopEmpty: '找不到相符的 SOP',
            skillEmpty: '找不到相符的 Skill',
            installedHeader: '── 已就緒 / 已安裝 ──',
            recommendPlaceholder: '搜尋推薦項目...',
            sopPlaceholder: '搜尋 SOP 名稱、ID 或分類...',
            skillPlaceholder: '搜尋 Skill 名稱、描述、標籤或分類...',
            readyBadge: '✅ 已安裝',
            uninstallBadge: '🗑 可解除安裝',
            actionable: '⚡ 可{action} (SOP)',
            actionableShort: '⚡ 可{action}',
            normalPermission: '一般權限',
            risk: '風險 {value}',
            unknownRisk: '未標示',
            otherCategory: '其他',
            skillSourceHermes: '來自 Hermes Agent',
            skillHermesBadgeTitle: '由 Hermes Agent 轉換而來',
        },
        actions: {
            install: '安裝',
            uninstall: '解除安裝',
            run: '執行',
            installTitle: '安裝 {title}',
            uninstallTitle: '解除安裝 {title}',
        },
        categories: {
            'AI Engine': 'AI 引擎',
            Productivity: '工作效率',
            Browser: '瀏覽器',
            Entertainment: '娛樂',
            'Data Protection': '資料保護',
            'System Cleanup': '系統清理',
            'System Optimization': '系統優化',
            'System Settings / Language': '系統設定 / 語言',
            'backup and restore': '備份與還原',
            'Backup and Restore': '備份與還原',
            'browser runtime': '瀏覽器執行環境',
            'Browser Runtime': '瀏覽器執行環境',
            'System Utilities': '系統工具',
            System: '系統',
            Cleanup: '清理',
            Backup: '備份',
            Maintenance: '維護',
            General: '一般',
            Skills: '技能',
            ai: 'AI',
            communication: '通訊',
            creative: '創作',
            data: '資料',
            development: '開發',
            devops: 'DevOps',
            iot: '物聯網',
            knowledge: '知識',
            media: '媒體',
            meta: '自我改進',
            platform: '平台',
            productivity: '工作效率',
            research: '研究',
            security: '安全',
        },
        risks: {
            Low: '低',
            Medium: '中',
            High: '高',
        },
        statuses: {
            pending: '待執行',
            running: '執行中',
            success: '已完成',
            skipped: '已跳過',
            failed: '失敗',
        },
        sopUi: {
            rec_install_ollama: { title: '安裝 Ollama 本地 AI 引擎', description: '下載並安裝 Ollama，讓 Visual Agent 具備本地語意理解能力', category: 'AI 引擎' },
            rec_pull_llm_model: { title: '下載語言模型 (Gemma 4 E2B QAT)', description: '下載 Gemma 4 E2B QAT 語言模型，約 1.1GB，完成後即可開始本地對話', category: 'AI 引擎' },
            rec_driver_check: { title: '檢查並安裝驅動程式', description: '掃描硬體裝置並確認驅動程式是否為最新版本', category: '系統優化' },
            rec_remove_copilot: { title: '移除 Windows Copilot', description: '停用並移除 Windows 內建的 Copilot 功能', category: '系統清理' },
            rec_install_chrome: { title: '安裝 Google Chrome', description: '下載並安裝 Chrome 瀏覽器，設為預設瀏覽器', category: '瀏覽器' },
            rec_backup: { title: '建立系統還原點', description: '建立系統還原點，保護重要系統狀態', category: '資料保護' },
            rec_office: { title: '安裝 LibreOffice', description: '安裝免費開源辦公套件，支援 Microsoft Office 格式', category: '工作效率' },
            rec_steam: { title: '安裝 Steam', description: '安裝 Steam 遊戲平台，擴充你的遊戲庫', category: '娛樂' },
            sys_lang_en_us: { title: '安裝英文語言包與輸入法', category: '系統設定 / 語言' },
            sys_lang_ja_jp: { title: '安裝日文語言包與輸入法', category: '系統設定 / 語言' },
            sys_lang_zh_cn: { title: '安裝簡體中文語言包與輸入法', category: '系統設定 / 語言' },
            sys_lang_zh_tw: { title: '安裝繁體中文語言包與輸入法', category: '系統設定 / 語言' },
            sys_backup_user_files: { title: '備份文件資料夾', description: '把使用者「文件」複製到 Backups 資料夾，不刪除目的地既有檔案', category: '備份與還原' },
            sys_restore_user_files: { title: '還原文件資料夾', description: '從 Backups 資料夾還原到使用者「文件」，並逐一比對檔案大小', category: '備份與還原' },
            install_playwright_chromium: { title: '安裝 Playwright Chromium', description: '下載 Browser Use 所需的 Chromium，完成後瀏覽器分頁會自動出現', category: '瀏覽器執行環境' },
            install_winhance: { title: '安裝 WinHance 系統工具', description: '從官方 GitHub release 下載並靜默安裝 WinHance（需要系統管理員權限）', category: '系統工具' },
        }
    },
    'en-US': {
        localeLabel: 'English',
        splash: {
            firstRun: 'First launch. Preparing the environment, please wait...',
            starting: 'Starting backend server, please wait...',
        },
        titlebar: {
            file: 'File',
            view: 'View',
            help: 'Help',
            diagnostics: 'Diagnostics',
            about: 'About',
            aiReady: 'AI Ready',
            modelNotReady: 'Model Not Ready',
            engineNotReady: 'AI Engine Not Ready',
            aiSettings: 'Configure AI Engine',
            toggleSidebar: 'Toggle Sidebar (Ctrl+B)',
            toggleLog: 'Toggle Task Log (Ctrl+J)',
            toggleChat: 'Toggle AI Chat (Ctrl+Alt+B)',
            refresh: 'Refresh',
            exit: 'Exit',
        },
        footer: {
            tasks: '{count} tasks',
            switchTo: 'Switch to Traditional Chinese',
            importTasks: 'Import Tasks',
            exportTasks: 'Export Tasks',
        },
        tabs: {
            recommend: '💡 Recommended',
            sops: '📚 SOPs',
            hardware: 'Hardware',
            todolist: 'Tasks',
            logs: '📝 Task Log',
            emptyMessage: 'Waiting for task execution...',
            exps: '🧠 Exp. Log',
            aiChat: '💬 AI Chat',
            skills: '🧩 Skills',
            browser: 'Browser',
            chalkboard: 'Chalkboard',
        },
        hardware: {
            title: '🌡️ System Hardware',
            subtitle: 'Real-time monitoring of local PC health and performance',
            cpu: 'Processor (CPU)',
            gpu: 'Graphics (GPU)',
            ram: 'Memory (RAM)',
            disk: 'Primary Disk Health',
            detecting: 'Detecting...',
            scanning: 'Scanning...',
            lastUpdate: 'Last Updated',
        },
        chalkboardWelcome: {
            title: 'Welcome to Visual Agent Beta',
            body: 'Launch recommended tools and browse quickly. Select tools from the sidebar or start a conversation with AI.',
            warn: '⚠️ AI is powerful but may make mistakes. Please verify and issue commands carefully.',
            hintTitle: 'Chalkboard Interactive',
            hintBody: 'Pick a chalk and start writing. Use the eraser to clear the board. Share your drawings with AI.',
            kicker: 'Interactive Chalkboard',
        },
        browser: {
            installChromium: 'Install Chromium',
            addedToTask: 'Added to task',
            installSopMissing: 'Browser unavailable: install SOP not found',
            runningInstallSop: 'Running Playwright Chromium install SOP...',
            unavailablePrefix: 'Browser unavailable: ',
            runtimeReady: 'Browser runtime ready: {browserExecutable}',
            runtimeNotDetected: 'Browser runtime not detected. Search paths: {searchPaths}',
        },
        models: {
            noResult: 'No matching models found',
        },
        ui: {
            opened: ' (Opened)',
        },
        chat: {
            clear: 'Clear Chat',
            mic: 'Voice Input',
            attachChalkboard: 'Attach Chalkboard',
            hint: 'Enter to send · Shift+Enter for newline',
            modelBadge: 'AI Model',
            switchModel: 'Switch Model',
            placeholder: 'Tell me what you need... e.g., "help me remove Copilot"',
            send: 'Send',
            connectionError: 'Chat connection error occurred.',
            localSessionNew: 'New Chat',
            localSessionDefault: 'Local Chat',
            pendingRowLocal: 'Local AI',
            pendingRowRemote: 'Remote AI',
            pendingIdle: 'Idle',
            pendingBusy: 'Thinking',
        },
        remote: {
            localTab: '💬 Local AI',
            remoteTab: 'Remote AI',
            disconnected: 'Disconnected',
            connecting: 'Connecting',
            connected: 'Connected',
            pending: 'Pending',
            connect: 'Connect',
            saveProfile: 'Save Names',
            disconnect: 'Disconnect',
            disconnectConfirm: 'Disconnect the current remote session?',
            deleteRemoteSessionConfirm: 'Delete this remote chat tab?',
            keepActiveRemoteSession: 'The active remote tab cannot be deleted. Disconnect it first.',
            shareScreen: 'Send Screen',
            attachFile: 'Attach File',
            connectionSettings: 'Connection Settings',
            shareScreenConfirm: 'The peer will be able to view the screen image you send.\n\nWarning: do not share sensitive information.',
            hostPlaceholder: 'Enter peer IP, e.g. 192.168.1.88',
            agentPlaceholder: 'AI Name',
            userPlaceholder: 'User Name',
            waitingHint: 'Waiting for remote connection. Port: 19168',
            acceptedHint: 'You accepted the conversation. Start chatting or supporting now.',
            requestTitle: 'Remote Connection Request',
            requestSummary: 'Another Visual Agent wants to talk to you',
            accept: 'Allow',
            reject: 'Reject',
            requestAccepted: 'You accepted the conversation. Start chatting or supporting now.',
            profileSaved: 'Remote identity saved',
            profileSaveFailed: 'Failed to save remote identity: {error}',
            respondFailed: 'Failed to respond to the connection request: {error}',
            connectSuccess: 'Connection request sent. Waiting for approval.',
            connectFailed: 'Remote connection failed: {error}',
            invitationTimeout: 'Connection invitation timed out.',
            invitationCancelled: 'Connection invitation cancelled.',
            peerCancelledInvitation: 'The peer cancelled the connection invitation.',
            inviteCountdown: '{seconds}s remaining',
            bannedRemaining: 'Temporarily blocked. Try again in {seconds}s.',
            noSession: 'Please create or select a remote session first',
            screenShared: 'Screen image sent to remote peer',
            screenFailed: 'Screen send failed: {error}',
            saveImage: 'Save Image',
            imageSaved: 'Shared image saved: {fileName}',
            modeUser: 'Send as Me',
            modeLocalAi: 'Send as Local AI',
            remoteAiTarget: 'Remote AI',
            remoteUserTarget: 'Remote User',
            connectDetails: 'Machine: {machineName}\nUser: {userName}\nAI: {agentName}\nIP: {ip}\nNote: accept this peer connection? If accepted, both sides and their AI chats can communicate.',
            peerDisconnected: 'Peer disconnected',
            fileAttached: 'Attached file: {fileName}',
            fileTooLarge: 'File too large. Choose a text file under 256KB.',
        },
        exps: {
            detailsTitle: 'Experience Details',
            detailSource: 'Source',
            detailUpdatedAt: 'Updated',
            searchPlaceholder: 'Search experiences, keywords...',
            exportButton: '⬇ Export',
            exportTooltip: 'Export all exps as Markdown',
            emptyMessage: 'No installation experience accumulated yet...',
            filter_all_sops: 'All SOPs',
            no_match: 'No matching experiences found.',
            no_data: 'No installation experiences yet...',
            unnamed: 'Unnamed Experience',
            noExpsToExport: 'No exps available to export',
            exportSuccess: 'exps exported: {fileName}',
            exportCancelled: 'Export exps cancelled',
            exportFallback: 'Native export failed, fallback to browser download: {error}',
        },
        settings: {
            title: 'AI Engine Settings',
            provider: 'AI Provider',
            helpTitle: 'Quick Setup',
            helpText: 'After choosing a provider, the system will prompt for API Key, Model Name, or Local URL.',
            baseUrl: 'Base URL',
            baseUrlPlaceholder: 'e.g., http://localhost:11434/v1',
            authType: 'Authentication',
            authNone: 'No Auth',
            authApiKey: 'API Key',
            authOAuth: 'OAuth 2.0 Client Credentials',
            apiKey: 'API Key',
            apiKeyPlaceholder: 'Bearer Token / API Key',
            tokenUrl: 'Token URL',
            clientId: 'Client ID',
            clientSecret: 'Client Secret',
            scope: 'Scope',
            audience: 'Audience / Resource',
            modelName: 'Model Name',
            modelNamePlaceholder: 'e.g., gemma4:e2b-it-qat',
            visionModel: 'Vision Model',
            visionModelPlaceholder: 'Leave empty for auto-selection',
            refresh: '🔄 Refresh',
            modelHelp: 'Cloud models usually need a manual name. Local models can be picked from the list.',
            visionHelp: 'Used for reading Chalkboard sketches and multi-modal content. Leave empty for auto-selection.',
            test: 'Test Model',
            textToolTitle: 'Text Tool',
            save: 'Save & Refresh',
            updated: 'AI engine settings updated, restarting services...',
            saveFailed: 'Save failed: {error}',
        },
        llm: {
            modelSwitched: 'Model switched to: {modelName}',
            modelSwitchedChat: 'I have now switched to **{modelName}**! Ready to start the conversation.',
            modelSwitchFailed: 'Model switch failed: {error}',
        },
        textTool: {
            title: 'Text Tool',
            content: 'Text Content',
            contentPlaceholder: 'Enter text to place on the chalkboard',
            fontFamily: 'Font',
            fontStyle: 'Font Style',
            fontSize: 'Font Size',
            color: 'Text Color',
            align: 'Alignment',
            bold: 'Bold',
            italic: 'Italic',
            usage: 'How to Use',
            usageText: 'Click "Create Text Box" then click on the chalkboard to place it. Drag to move or pull the 8 handles to resize. Click outside to finalize.',
            cancel: 'Cancel',
            apply: 'Create Text Box',
            fontOptions: {
                kaiti: 'Kai Ti',
                jhenghei: 'Jhenghei',
                yahei: 'YaHei',
                mingliu: 'MingLiU',
                arial: 'Arial',
                timesnewroman: 'Times New Roman',
                couriernew: 'Courier New',
            },
            styleOptions: {
                chalk: 'Chalk Handwriting',
                board: 'Blackboard',
                clean: 'Clean Sans-serif',
                serif: 'Classic Serif',
                mono: 'Monospace',
            },
            alignOptions: {
                left: 'Left',
                center: 'Center',
                right: 'Right',
            },
        },
        chalkboard: {
            exportSuccess: 'Chalkboard image exported: {fileName}',
            exportCancelled: 'Chalkboard export cancelled',
            exportFallback: 'Native export failed, fallback to browser download: {error}',
            imageReadFailed: 'Failed to read the image file: {error}',
            imageLoadFailed: 'The image could not be loaded. Make sure the file is a valid image.',
            tools: {
                eraser: 'Eraser',
                chalkWhite: 'White Chalk',
                chalkRed: 'Red Chalk',
                chalkYellow: 'Yellow Chalk',
                chalkGreen: 'Green Chalk',
                chalkBlue: 'Blue Chalk',
                sizeSmall: 'Small',
                sizeMedium: 'Medium',
                sizeLarge: 'Large',
                select: 'Select',
                line: 'Line',
                rect: 'Rectangle',
                circle: 'Circle',
                text: 'Text',
                copy: 'Copy',
                cut: 'Cut',
                paste: 'Paste',
                clear: 'Delete current page',
                clearConfirm: 'Delete the current Chalkboard page?',
                undo: 'Undo',
                upload: 'Upload Image',
                save: 'Save Image',
            },
        },
        ollama: {
            notDetected: 'Ollama not detected, automatically adding installation task',
            installing: 'Local AI engine (Ollama) not detected. System is automatically installing it, please allow permissions when prompted.',
            ready: 'Ollama is ready, automatically adding model download task',
            downloading: 'Ollama is ready, automatically downloading gemma4:e2b-it-qat language model, please wait...',
        },
        status: {
            llmReady: '🟢 AI Ready',
            modelNotReady: '🟡 Model Not Ready',
            engineNotReady: '🔴 AI Not Ready',
        },
        tasks: {
            exportSuccess: 'Task list exported: {fileName}',
            exportSuccessChat: 'Task list exported successfully.',
            exportCancelled: 'Task list export cancelled',
            exportFallback: 'Native export failed, fallback to browser download: {error}',
            exportFailed: 'Task list export failed: {error}',
            importSuccess: 'Task list imported',
            importFailed: 'Import failed',
            importReadFailed: 'Failed to read the import file: {error}',
        },
        diagnostics: {
            title: 'Diagnostics',
            loading: 'Collecting diagnostics...',
            failed: 'Failed to load diagnostics: {error}',
            copy: 'Copy Diagnostic Summary',
            copied: 'Diagnostic summary copied',
            app: 'Application',
            version: 'Version',
            pid: 'PID',
            node: 'Node',
            platform: 'Platform',
            executable: 'Executable',
            runtime: 'Runtime',
            ports: 'Ports',
            httpPort: 'HTTP 3210',
            remotePort: 'Remote TCP 19168',
            browser: 'Browser Use',
            llm: 'AI Engine',
            data: 'Data State',
            provider: 'Provider',
            baseUrl: 'Base URL',
            model: 'Model',
            available: 'Available',
            modelReady: 'Model Ready',
            error: 'Error',
            playwrightModule: 'Playwright module',
            chromiumRuntime: 'Chromium runtime',
            searchPaths: 'Search paths',
            installSop: 'Install SOP',
            appData: 'AppData',
            tasks: 'Tasks',
            sops: 'SOPs',
            skills: 'Skills',
            debugLog: 'Debug log tail',
            ready: 'Ready',
            missing: 'Missing',
            ok: 'OK',
            warning: 'Needs attention',
            notListening: 'not listening',
            pending: 'pending',
            running: 'running',
            empty: '(empty)',
        },
        todo: {
            emptyTitle: 'No running tasks at the moment',
            emptyHint: 'You can add tasks from the recommended list on the left or via chat',
        },
        buttons: {
            collapse: 'Collapse ▼',
            execute: 'Run',
            delete: 'Delete',
            addedToTask: 'Added to task',
            installChromium: 'Install Chromium',
        },
        task: {
            general: 'General',
            unnamedItem: 'Untitled Item',
            autoExecute: 'Auto-executing: {title}',
            addActionTask: 'Add {action} task',
            addRunTask: 'Add to work list',
            runActionNow: '{action} now',
            installCompleted: '{title} installed / executed successfully',
            uninstallCompleted: '{title} uninstalled successfully',
            installSkipped: '{title} already exists, so I skipped it',
            uninstallSkipped: '{title} is not currently in the system, so I skipped it',
            executionFailed: '{title} execution failed. You can check the task log below and I\'ll help you troubleshoot',
            startingProcess: 'Starting {title} process...',
            executionStarted: '{title} execution started! Please check the progress and logs below...',
            startingSOPProcess: 'Starting {action} process for {name}...',
            exportCancelled: 'Task list export cancelled',
            addedToList: 'Added {action}: {title}',
            addedSOPToList: 'Added {action} SOP: {name}',
            addFailed: 'Failed to add task',
            deleteFailed: 'Failed to delete task',
            startingAction: 'Starting {action}: {title}',
            startingSOPAction: 'Starting {action} SOP: {name}',
            detailStatus: 'Status',
            detailCategory: 'Category',
            detailAction: 'Action',
            detailSopId: 'SOP ID',
            detailCreatedAt: 'Created',
            detailLogs: 'Execution log',
            detailNoSop: '(none)',
        },
        sidebar: {
            recommendLoading: 'Loading recommendations...',
            recommendEmpty: 'No matching items found',
            sopLoading: 'Loading SOP list...',
            skillLoading: 'Loading Skills...',
            sopEmpty: 'No matching SOP found',
            skillEmpty: 'No matching Skills found',
            installedHeader: '-- Ready / Installed --',
            recommendPlaceholder: 'Search recommendations...',
            sopPlaceholder: 'Search SOP name, ID, or category...',
            skillPlaceholder: 'Search Skill name, description, tags, or category...',
            readyBadge: '✅ Installed',
            uninstallBadge: '🗑 Uninstall available',
            actionable: '⚡ {action} available (SOP)',
            actionableShort: '⚡ {action} available',
            normalPermission: 'Standard User',
            risk: 'Risk {value}',
            unknownRisk: 'Unspecified',
            otherCategory: 'Other',
            skillSourceHermes: 'From Hermes Agent',
            skillHermesBadgeTitle: 'Converted from Hermes Agent',
        },
        actions: {
            install: 'Install',
            uninstall: 'Uninstall',
            run: 'Run',
            installTitle: 'Install {title}',
            uninstallTitle: 'Uninstall {title}',
        },
        categories: {
            'AI Engine': 'AI Engine',
            Productivity: 'Productivity',
            Browser: 'Browser',
            Entertainment: 'Entertainment',
            'Data Protection': 'Data Protection',
            'System Cleanup': 'System Cleanup',
            'System Optimization': 'System Optimization',
            'System Settings / Language': 'System Settings / Language',
            'AI 引擎': 'AI Engine',
            '工作效率': 'Productivity',
            '瀏覽器': 'Browser',
            '娛樂': 'Entertainment',
            '資料保護': 'Data Protection',
            '系統清理': 'System Cleanup',
            '系統優化': 'System Optimization',
            '系統設定 / 語言': 'System Settings / Language',
            'backup and restore': 'Backup and Restore',
            'browser runtime': 'Browser Runtime',
            'System Utilities': 'System Utilities',
            System: 'System',
            Cleanup: 'Cleanup',
            Backup: 'Backup',
            Maintenance: 'Maintenance',
            General: 'General',
            '備份與還原': 'Backup and Restore',
            '瀏覽器執行環境': 'Browser Runtime',
            '系統工具': 'System Utilities',
            '系統': 'System',
            '清理': 'Cleanup',
            '備份': 'Backup',
            '維護': 'Maintenance',
            '一般': 'General',
            Skills: 'Skills',
            ai: 'AI',
            communication: 'Communication',
            creative: 'Creative',
            data: 'Data',
            development: 'Development',
            devops: 'DevOps',
            iot: 'IoT',
            knowledge: 'Knowledge',
            media: 'Media',
            meta: 'Self-Improvement',
            platform: 'Platform',
            productivity: 'Productivity',
            research: 'Research',
            security: 'Security',
        },
        risks: {
            Low: 'Low',
            Medium: 'Medium',
            High: 'High',
            '低': 'Low',
            '中': 'Medium',
            '高': 'High',
        },
        statuses: {
            pending: 'Pending',
            running: 'Running',
            success: 'Completed',
            skipped: 'Skipped',
            failed: 'Failed',
        },
        sopUi: {
            rec_install_ollama: { title: 'Install Ollama Local AI Engine', description: 'Install Ollama to give Visual Agent local language understanding.', category: 'AI Engine' },
            rec_pull_llm_model: { title: 'Download Language Model (Gemma 4 E2B QAT)', description: 'Download the Gemma 4 E2B QAT model, about 1.1 GB, for local chat.', category: 'AI Engine' },
            rec_driver_check: { title: 'Scan and Install Drivers', description: 'Check hardware devices and update missing or outdated drivers.', category: 'System Optimization' },
            rec_remove_copilot: { title: 'Remove Windows Copilot', description: 'Disable and remove the built-in Windows Copilot feature.', category: 'System Cleanup' },
            rec_install_chrome: { title: 'Install Google Chrome', description: 'Install Chrome and set it as the default browser.', category: 'Browser' },
            rec_backup: { title: 'Create a Restore Point', description: 'Create a Windows restore point before major system changes.', category: 'Data Protection' },
            rec_office: { title: 'Install LibreOffice', description: 'Install the free office suite with Microsoft Office compatibility.', category: 'Productivity' },
            rec_steam: { title: 'Install Steam', description: 'Install Steam and expand your game library.', category: 'Entertainment' },
            sys_lang_en_us: { title: 'Install English Language Pack and Input Method', category: 'System Settings / Language' },
            sys_lang_ja_jp: { title: 'Install Japanese Language Pack and Input Method', category: 'System Settings / Language' },
            sys_lang_zh_cn: { title: 'Install Simplified Chinese Language Pack and Input Method', category: 'System Settings / Language' },
            sys_lang_zh_tw: { title: 'Install Traditional Chinese Language Pack and Input Method', category: 'System Settings / Language' },
            sys_backup_user_files: { title: 'Documents Folder Backup', description: 'Copy the user Documents folder into the Backups folder without deleting existing files there.', category: 'Backup and Restore' },
            sys_restore_user_files: { title: 'Documents Folder Restore', description: 'Restore Documents from the Backups folder and verify every restored file size.', category: 'Backup and Restore' },
            install_playwright_chromium: { title: 'Install Playwright Chromium', description: 'Download the Chromium runtime Browser Use needs; the Browser tab appears once it is installed.', category: 'Browser Runtime' },
            install_winhance: { title: 'Install the WinHance Utility', description: 'Download and silently install WinHance from the official GitHub release (requires administrator rights).', category: 'System Utilities' },
        }
    }
};

Object.assign(I18N['zh-TW'].remote, {
    cancelConnect: '取消連線',
    connectingTo: 'connecting to {host}.',
    waitingResponse: 'waiting for response.',
});

Object.assign(I18N['en-US'].remote, {
    cancelConnect: 'Cancel Connect',
    connectingTo: 'connecting to {host}.',
    waitingResponse: 'waiting for response.',
});

function getLocalePack() {
    return I18N[currentLocale] || I18N['zh-TW'];
}

function formatI18n(template, vars = {}) {
    return String(template || '').replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? '');
}

function t(path, vars = {}) {
    const parts = path.split('.');
    let value = getLocalePack();
    for (const part of parts) {
        value = value?.[part];
    }
    if (typeof value === 'string') {
        return formatI18n(value, vars);
    }
    return value;
}
const llmDot = $('#llmDot');
const llmLabel = $('#llmLabel');
const llmStatus = $('#llmStatus');
const statusLLM = $('#statusLLM');
const statusTasks = $('#statusTasks');
const chatModelBadge = $('#chatModelBadge');

const chalkboardState = {
    tool: 'none',
    color: '#f5f1e8',
    size: 4,
    eraserSize: 28,
    drawing: false,
    hasInteracted: false,
    hintDrawn: false,
    ctx: null,
    resizeFrame: null,
    lastPoint: null,
    cssWidth: 0,
    cssHeight: 0,
    dragStart: null,
    dragSnapshot: null,
    pendingImage: null,
    pendingText: null,
    pendingTextRect: null,
    pendingTextSnapshot: null,
    pendingTextPreviewUrl: null,
    selectionRect: null,
    clipboardImage: null,
    hoverPoint: null,
    dragPresetEnd: null,
    pendingShapePreview: false,
    textManipulation: null,
    textToolSettings: {
        content: '',
        fontFamily: '"DFKai-SB", "BiauKai", serif',
        fontStyle: 'chalk',
        fontSize: 28,
        color: '#f5f1e8',
        align: 'left',
        bold: true,
        italic: false
    },
    textToolResolver: null,
    history: [],
    future: [],
    hasUserContent: false,
    pages: [{ snapshot: null, hasInteracted: false, hasUserContent: false, history: [], future: [] }],
    activePageIndex: 0,
};

const LOCAL_NOAUTH_PROVIDERS = ['Ollama', 'vLLM', 'SGLang', 'LM Studio'];
const API_KEY_ONLY_PROVIDERS = Object.keys(PROVIDER_DEFAULTS).filter(
    p => !LOCAL_NOAUTH_PROVIDERS.includes(p) && p !== 'Customer Provider'
);
const PROVIDER_HELP = {
    'OpenAI': {
        title: 'OpenAI',
        text: currentLocale === 'en-US' ? 'Just fill in API Key and model name. OpenAI focuses on API Key.' : '填入 API Key 與模型名稱即可。OpenAI API 目前仍以 API Key 為主。',
        model: '例如 gpt-4.1、gpt-4o-mini。'
    },
    'Google Gemini': {
        title: 'Gemini',
        text: currentLocale === 'en-US' ? 'Uses Google official OpenAI compatibility endpoint. Usually needs API Key and model.' : '這裡走 Google 官方 OpenAI compatibility 入口，通常需要 API Key 與 model 名稱。',
        model: '例如 gemini-2.5-flash。'
    },
    'Anthropic Claude': {
        title: 'Anthropic Native',
        text: currentLocale === 'en-US' ? 'Uses Anthropic native API. Please provide API Key and Claude model.' : 'Anthropic 走原生 API，不硬套 OpenAI-compatible。請填 API Key 與 Claude model。',
        model: currentLocale === 'en-US' ? 'e.g. claude-sonnet-4-20250514.' : '例如 claude-sonnet-4-20250514。'
    },
    'Ollama': {
        title: currentLocale === 'en-US' ? 'Local Ollama' : '本地 Ollama',
        text: currentLocale === 'en-US' ? 'Usually no API Key needed. If local service is up, just select a model.' : '通常不需要 API Key。只要本機服務已啟動，就可以直接選模型。',
        model: currentLocale === 'en-US' ? 'Recommended to pick directly from list.' : '建議直接從模型清單選擇。'
    },
    'Customer Provider': {
        title: currentLocale === 'en-US' ? 'Custom Provider' : '自訂 Provider',
        text: currentLocale === 'en-US' ? 'For Enterprise Gateway or self-hosted. Choose API Key or OAuth 2.0 Client Credentials.' : '用於企業 Gateway 或自架服務。可選 API Key 或 OAuth 2.0 Client Credentials。',
        model: currentLocale === 'en-US' ? 'Please fill in the exact model name supported by the server.' : '請填服務端實際支援的模型名稱。'
    }
};

function getProviderAuthMode(provider) {
    if (LOCAL_NOAUTH_PROVIDERS.includes(provider)) return 'none_only';
    if (API_KEY_ONLY_PROVIDERS.includes(provider)) return 'api_key_only';
    return 'flex';
}

function getProviderDisplayLabel(provider) {
    return provider;
}

function updateProviderHelp(provider) {
    const help = PROVIDER_HELP[provider] || {
        title: getProviderDisplayLabel(provider),
        text: currentLocale === 'en-US'
            ? 'Fill in the API Key, connection URL, and model name required by this provider.'
            : '請填入此 provider 需要的 API Key、連線網址與模型名稱。',
        model: currentLocale === 'en-US'
            ? 'If the service supports a model list, you can refresh and select directly.'
            : '若服務支援模型清單，可直接刷新後選擇。'
    };

    if (providerHelpTitle) providerHelpTitle.textContent = help.title;
    if (providerHelpText) providerHelpText.textContent = help.text;
    if (modelHelpText) modelHelpText.textContent = help.model;
}

function getAuthPayload() {
    const authType = settingAuthType?.value || 'api_key';
    const authConfig = { type: authType };

    if (authType === 'api_key') {
        authConfig.apiKey = settingApiKey2?.value.trim() || '';
    } else if (authType === 'oauth_client_credentials') {
        authConfig.tokenUrl = settingTokenUrl?.value.trim() || '';
        authConfig.clientId = settingClientId?.value.trim() || '';
        authConfig.clientSecret = settingClientSecret?.value.trim() || '';
        authConfig.scope = settingScope?.value.trim() || '';
        authConfig.audience = settingAudience?.value.trim() || '';
    }

    return authConfig;
}

function updateAuthFields(authType = 'api_key') {
    if (apiKeyGroup) apiKeyGroup.style.display = authType === 'api_key' ? 'block' : 'none';
    if (oauthFields) oauthFields.style.display = authType === 'oauth_client_credentials' ? 'block' : 'none';
    if (settingApiKey) settingApiKey.closest('.form-group').style.display = 'none';
}

function syncProviderAuthUI(provider) {
    const mode = getProviderAuthMode(provider);
    updateProviderHelp(provider);

    if (mode === 'none_only') {
        if (authTypeGroup) authTypeGroup.style.display = 'none';
        if (settingAuthType) settingAuthType.value = 'none';
        updateAuthFields('none');
        return;
    }

    if (mode === 'api_key_only') {
        if (authTypeGroup) authTypeGroup.style.display = 'none';
        if (settingAuthType) settingAuthType.value = 'api_key';
        updateAuthFields('api_key');
        return;
    }

    if (authTypeGroup) authTypeGroup.style.display = 'block';
    updateAuthFields(settingAuthType?.value || 'api_key');
}

// ── API Helpers ────────────────────────────────────────────────────
let localApiToken = '';
let localApiTokenRequest = null;

async function ensureLocalApiToken() {
    if (localApiToken) return localApiToken;
    if (!localApiTokenRequest) {
        localApiTokenRequest = fetch(`${API}/api/meta`, {
            headers: { Accept: 'application/json' },
            cache: 'no-store',
        }).then(async (res) => {
            const data = await res.json();
            if (!res.ok || !data.success || !data.localApiToken) {
                throw new Error(data.error || 'Failed to initialize local API access');
            }
            localApiToken = data.localApiToken;
            return localApiToken;
        }).finally(() => {
            localApiTokenRequest = null;
        });
    }
    return localApiTokenRequest;
}

async function api(endpoint, options = {}) {
    try {
        const sendRequest = async () => {
            const headers = {
                'Content-Type': 'application/json',
                ...(options.headers || {}),
            };
            if (endpoint !== '/api/meta') {
                headers['X-Visual-Agent-Token'] = await ensureLocalApiToken();
            }
            return fetch(`${API}${endpoint}`, {
                ...options,
                headers,
                body: options.body ? JSON.stringify(options.body) : undefined,
            });
        };

        let res = await sendRequest();
        if (res.status === 401 && endpoint !== '/api/meta') {
            localApiToken = '';
            res = await sendRequest();
        }
        return await res.json();
    } catch (err) {
        if (err.name === 'AbortError') throw err;
        console.error('[API]', endpoint, err);
        return { success: false, error: err.message };
    }
}

let _markedInited = false;
// XSS 防護：AI / 遠端 peer 回傳的內容經 marked 解析後可能含 <img onerror>、<svg onload>
// 等可執行標記（遠端協作時對方 AI 可送任意內容）。DOMPurify 在 renderMarkdown 這個共同
// 出口統一淨化，保留 GFM 表格、連結、程式碼等結構，移除 event handler 與 script。
function sanitizeMarkdownHtml(html) {
    const purifier = typeof DOMPurify === 'undefined' ? null : DOMPurify;
    return sanitizeHtml(html, purifier);
}
function renderMarkdown(text = '') {
    if (typeof marked !== 'undefined') {
        if (!_markedInited) {
            marked.setOptions({ gfm: true, breaks: true, pedantic: false });
            _markedInited = true;
        }
        try {
            return sanitizeMarkdownHtml(marked.parse(String(text || '')));
        } catch (e) {
            console.warn('[Markdown] parse error:', e.message);
        }
    }

    const escaped = escapeHtml(String(text || ''));
    const lines = escaped.split('\n');
    const html = [];
    let inList = false;
    let inCode = false;

    const closeList = () => {
        if (inList) {
            html.push('</ul>');
            inList = false;
        }
    };

    lines.forEach((line) => {
        if (line.startsWith('```')) {
            closeList();
            html.push(inCode ? '</code></pre>' : '<pre><code>');
            inCode = !inCode;
            return;
        }
        if (inCode) {
            html.push(`${line}\n`);
            return;
        }
        const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);
        if (headingMatch) {
            closeList();
            html.push(`<h${headingMatch[1].length}>${headingMatch[2]}</h${headingMatch[1].length}>`);
            return;
        }
        const listMatch = line.match(/^\s*[-*]\s+(.*)$/);
        if (listMatch) {
            if (!inList) {
                html.push('<ul>');
                inList = true;
            }
            html.push(`<li>${listMatch[1]}</li>`);
            return;
        }
        closeList();
        if (!line.trim()) {
            html.push('<br>');
            return;
        }
        html.push(`<p>${line}</p>`);
    });
    closeList();
    let output = html.join('');
    output = output
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*])\*(.+?)\*/g, '$1<em>$2</em>')
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
    return output;
}

function linkifyPlainUrls(text = '') {
    const src = String(text || '');
    // Convert bare URLs to markdown links, but keep existing markdown links untouched.
    const protectedText = src.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (m) => `__MDLINK__${btoa(unescape(encodeURIComponent(m)))}__`);
    const linked = protectedText.replace(/(^|[\s(])((https?:\/\/)[^\s<>()]+)/gi, (m, prefix, url) => {
        return `${prefix}[${url}](${url})`;
    });
    return linked.replace(/__MDLINK__([A-Za-z0-9+/=]+)__/g, (_, b64) => {
        try {
            return decodeURIComponent(escape(atob(b64)));
        } catch {
            return '';
        }
    });
}

async function openExternalUrl(url = '') {
    const target = String(url || '').trim();
    if (!/^https?:\/\//i.test(target)) return;
    try {
        const result = await api('/api/open-external-url', {
            method: 'POST',
            body: { url: target },
        });
        if (result?.success) return;
    } catch {
        // fallback below
    }
    try {
        window.open(target, '_blank', 'noopener,noreferrer');
    } catch {
        // ignore
    }
}

function bindExternalLinks(root) {
    if (!root) return;
    root.querySelectorAll('a[href]').forEach((anchor) => {
        if (anchor.dataset.externalBound === '1') return;
        anchor.dataset.externalBound = '1';
        anchor.addEventListener('click', (event) => {
            const href = String(anchor.getAttribute('href') || '').trim();
            if (!/^https?:\/\//i.test(href)) return;
            event.preventDefault();
            event.stopPropagation();
            openExternalUrl(href);
        });
    });
}

function setBrowserStatus(text = '', actionEl = null) {
    if (browserStatusText) browserStatusText.textContent = String(text || '').trim();
    if (browserStatusAction) {
        browserStatusAction.innerHTML = '';
        browserStatusAction.style.display = actionEl ? 'inline-flex' : 'none';
        if (actionEl) browserStatusAction.appendChild(actionEl);
    }
}

function getSopById(sopId = '') {
    const target = String(sopId || '').trim();
    if (!target) return null;
    return sopsList.find((item) => String(item.id || '').trim() === target) || null;
}

function createBrowserInstallButton() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'browser-btn primary';
    button.textContent = browserInstallQueued ? t('browser.addedToTask') : t('browser.installChromium');
    button.disabled = browserInstallQueued;
    button.addEventListener('click', async () => {
        if (browserInstallQueued) return;
        browserInstallQueued = true;
        button.disabled = true;
        button.textContent = t('browser.addedToTask');
        try {
            let sop = getSopById('install_playwright_chromium');
            if (!sop) {
                await loadSops();
                sop = getSopById('install_playwright_chromium');
            }
            if (!sop) {
                browserInstallQueued = false;
                setBrowserStatus(`${t('browser.unavailablePrefix')}${t('browser.installSopMissing')}`);
                return;
            }
            setBrowserStatus(t('browser.runningInstallSop'));
            await addAndExecuteSop(sop);
        } catch (error) {
            browserInstallQueued = false;
            button.disabled = false;
            button.textContent = t('browser.installChromium');
            throw error;
        }
    });
    return button;
}

function setBrowserUnavailableStatus(errorMessage = '') {
    const message = String(errorMessage || '').trim();
    if (message.includes('install_playwright_chromium')) {
        setBrowserStatus(`${t('browser.unavailablePrefix')}${message}`, createBrowserInstallButton());
        return;
    }
    setBrowserStatus(`${t('browser.unavailablePrefix')}${message || 'unknown error'}`);
}

function syncBrowserTabAvailability(isReady) {
    browserRuntimeReady = !!isReady;
    const tabEl = $('#tab-browser');
    if (tabEl) tabEl.classList.toggle('hidden', !browserRuntimeReady);
    if (!browserRuntimeReady) {
        openTabs = openTabs.filter((id) => id !== 'browser');
        if (activeTab === 'browser') {
            switchTab('chalkboard');
        }
    } else if (!openTabs.includes('browser')) {
        openTabs.push('browser');
    }
}

async function refreshBrowserRuntimeAvailability() {
    try {
        const data = await api('/api/meta');
        if (data.success) {
            syncBrowserTabAvailability(!!data.browserAvailable);
            if (data.browserAvailable) {
                browserInstallQueued = false;
                addUILog(t('browser.runtimeReady', { browserExecutable: data.browserExecutable || (currentLocale === 'en-US' ? 'detected' : '已偵測到') }), 'success');
            } else if (data.browserSearchPaths?.length) {
                addUILog(t('browser.runtimeNotDetected', { searchPaths: data.browserSearchPaths.join('; ') }), 'warn');
            }
        }
    } catch (e) {
        console.error('Refresh browser runtime failed', e);
    }
}

async function waitForTaskCompletion(taskId, timeoutMs = 10 * 60 * 1000) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
        await loadTodo();
        const task = todoList.find((item) => String(item.id || '') === String(taskId || ''));
        if (task && ['success', 'failed', 'skipped'].includes(task.status)) {
            return task;
        }
        await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    return null;
}

function monitorBrowserInstallTask(taskId = '') {
    const id = String(taskId || '').trim();
    if (!id || monitoredBrowserInstallTaskIds.has(id)) return;
    monitoredBrowserInstallTaskIds.add(id);
    waitForTaskCompletion(id).then(async (task) => {
        monitoredBrowserInstallTaskIds.delete(id);
        await refreshBrowserRuntimeAvailability();
        if (task?.status === 'success' && browserRuntimeReady) {
            addUILog(currentLocale === 'en-US'
                ? '🌐 Browser install completed. Browser tab is now available.'
                : '🌐 Browser 安裝完成，Browser 分頁已可使用。', 'success');
            openTab('browser');
        } else if (task?.status === 'failed') {
            browserInstallQueued = false;
            addUILog(currentLocale === 'en-US'
                ? '❌ Browser install task failed. Check task logs.'
                : '❌ Browser 安裝任務失敗，請查看工作日誌。', 'error');
        }
    }).catch((error) => {
        monitoredBrowserInstallTaskIds.delete(id);
        browserInstallQueued = false;
        addUILog(currentLocale === 'en-US'
            ? `❌ Browser install monitor failed: ${error.message || error}`
            : `❌ Browser 安裝監控失敗：${error.message || error}`, 'error');
    });
}

async function runBrowserInstallWorkflow() {
    if (browserInstallQueued) {
        setBrowserStatus('Browser install task already queued.');
        return false;
    }
    browserInstallQueued = true;
    let sop = getSopById('install_playwright_chromium');
    if (!sop) {
        await loadSops();
        sop = getSopById('install_playwright_chromium');
    }
    if (!sop) {
        browserInstallQueued = false;
        setBrowserStatus('Browser unavailable: install SOP not found');
        return false;
    }
    setBrowserStatus('Running Playwright Chromium install SOP...');
    try {
        await addAndExecuteSop(sop);
    } catch (error) {
        browserInstallQueued = false;
        throw error;
    }
    const doneTask = await waitForTaskCompletion(todoList.find((task) => String(task.skillId || '') === 'install_playwright_chromium')?.id || '');
    await refreshBrowserRuntimeAvailability();
    if (doneTask?.status !== 'success') {
        browserInstallQueued = false;
    }
    if (doneTask?.status === 'success' && browserRuntimeReady) {
        openTab('browser');
        await ensureBrowserSessionStarted();
        await refreshBrowserSnapshot();
        startBrowserSnapshotPolling();
    }
    return true;
}

function updateBrowserSnapshot(snapshotDataUrl = '', pageTitle = '', pageUrl = '', imageUnchanged = false) {
    if (browserPageTitle) browserPageTitle.textContent = pageTitle || '';
    if (browserSnapshotImage && !imageUnchanged) {
        if (snapshotDataUrl) {
            browserSnapshotImage.src = snapshotDataUrl;
            browserSnapshotImage.style.display = 'block';
            if (browserEmptyState) browserEmptyState.style.display = 'none';
        } else {
            browserSnapshotImage.removeAttribute('src');
            browserSnapshotImage.style.display = 'none';
            if (browserEmptyState) browserEmptyState.style.display = 'flex';
        }
    }
    if (pageUrl) {
        browserTabState.currentUrl = pageUrl;
        if (browserUrlInput && document.activeElement !== browserUrlInput) {
            browserUrlInput.value = pageUrl;
        }
    }
}

function applyBrowserSnapshotResponse(data = {}, fallbackUrl = '') {
    browserTabState.snapshotHash = data.snapshotHash || '';
    updateBrowserSnapshot(data.snapshotDataUrl || '', data.title || '', data.url || fallbackUrl, Boolean(data.unchanged));
}

async function ensureBrowserSessionStarted() {
    if (browserTabState.started) return true;
    setBrowserStatus('Starting Playwright session...');
    const result = await api('/api/browser/session/start', { method: 'POST', body: {} });
    if (!result?.success) {
        setBrowserUnavailableStatus(result?.error || 'unknown error');
        return false;
    }
    browserTabState.started = true;
    setBrowserStatus('Browser session ready');
    return true;
}

async function refreshBrowserSnapshot() {
    if (!browserTabState.started) return;
    // fullPage 截圖可能比 2 秒輪詢間隔久；重疊呼叫會堆疊多份 Playwright 截圖。
    if (browserTabState.snapshotInFlight || browserTabState.snapshotActionsInFlight > 0) return;
    browserTabState.snapshotInFlight = true;
    // 只有導覽 / 上一頁這類使用者操作會推進序號；輪詢本身不可把較新的導覽結果判為過期。
    const seq = browserTabState.snapshotSeq;
    try {
        const since = browserTabState.snapshotHash;
        const data = await api(`/api/browser/session/snapshot${since ? `?since=${encodeURIComponent(since)}` : ''}`);
        // 導覽已發出時，這份晚到的舊畫面不可覆蓋它。
        if (seq !== browserTabState.snapshotSeq) return;
        if (!data?.success) {
            setBrowserStatus(`Snapshot failed: ${data?.error || 'unknown error'}`);
            return;
        }
        applyBrowserSnapshotResponse(data);
        setBrowserStatus(data.url ? `Viewing: ${data.url}` : 'Browser session ready');
    } finally {
        browserTabState.snapshotInFlight = false;
    }
}

function startBrowserSnapshotPolling() {
    if (browserTabState.snapshotTimer) return;
    browserTabState.snapshotTimer = setInterval(() => {
        if (activeTab !== 'browser') return;
        refreshBrowserSnapshot();
    }, 2000);
}

function stopBrowserSnapshotPolling() {
    if (!browserTabState.snapshotTimer) return;
    clearInterval(browserTabState.snapshotTimer);
    browserTabState.snapshotTimer = null;
}

async function browserNavigate(url = '') {
    const target = String(url || '').trim();
    if (!target) return;
    const ok = await ensureBrowserSessionStarted();
    if (!ok) return;
    setBrowserStatus(`Navigating: ${target}`);
    const seq = ++browserTabState.snapshotSeq;
    browserTabState.snapshotActionsInFlight += 1;
    try {
        const data = await api('/api/browser/session/navigate', {
            method: 'POST',
            body: { url: target },
        });
        if (seq !== browserTabState.snapshotSeq) return;
        if (!data?.success) {
            setBrowserStatus(`Navigate failed: ${data?.error || 'unknown error'}`);
            return;
        }
        applyBrowserSnapshotResponse(data, target);
        setBrowserStatus(`Loaded: ${data.url || target}`);
    } finally {
        browserTabState.snapshotActionsInFlight -= 1;
    }
}

async function browserAction(action = '') {
    const ok = await ensureBrowserSessionStarted();
    if (!ok) return;
    const seq = ++browserTabState.snapshotSeq;
    browserTabState.snapshotActionsInFlight += 1;
    try {
        const data = await api('/api/browser/session/action', {
            method: 'POST',
            body: { action },
        });
        if (seq !== browserTabState.snapshotSeq) return;
        if (!data?.success) {
            setBrowserStatus(`${action} failed: ${data?.error || 'unknown error'}`);
            return;
        }
        applyBrowserSnapshotResponse(data);
        setBrowserStatus(`Done: ${action}`);
    } finally {
        browserTabState.snapshotActionsInFlight -= 1;
    }
}

function getMentionHighlightNames() {
    const session = getActiveRemoteSession();
    return [
        remoteProfile?.userName,
        remoteProfile?.agentName,
        session?.peer?.userName,
        session?.peer?.agentName,
    ]
        .map((item) => normalizeRemoteDisplayString(item).trim())
        .filter(Boolean)
        .filter((item, index, array) => array.findIndex((value) => value.toLowerCase() === item.toLowerCase()) === index);
}

function highlightMentionsInHtml(html = '', names = []) {
    if (!html || !names.length) return html;
    const template = document.createElement('template');
    template.innerHTML = html;
    const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
    const escapedNames = names
        .map((item) => item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .sort((a, b) => b.length - a.length);
    if (!escapedNames.length) return html;
    const mentionRegex = new RegExp(`@(${escapedNames.join('|')})(?=\\b|\\s|$)`, 'gi');
    const nodes = [];
    while (walker.nextNode()) {
        nodes.push(walker.currentNode);
    }
    nodes.forEach((node) => {
        if (!node.nodeValue || !mentionRegex.test(node.nodeValue)) return;
        mentionRegex.lastIndex = 0;
        const fragment = document.createDocumentFragment();
        let lastIndex = 0;
        node.nodeValue.replace(mentionRegex, (match, name, offset) => {
            if (offset > lastIndex) {
                fragment.appendChild(document.createTextNode(node.nodeValue.slice(lastIndex, offset)));
            }
            const span = document.createElement('span');
            span.className = 'mention-highlight';
            span.textContent = `@${name}`;
            fragment.appendChild(span);
            lastIndex = offset + match.length;
            return match;
        });
        if (lastIndex < node.nodeValue.length) {
            fragment.appendChild(document.createTextNode(node.nodeValue.slice(lastIndex)));
        }
        node.parentNode?.replaceChild(fragment, node);
    });
    return template.innerHTML;
}

function getSortedRemoteSessions() {
    return [...(remoteState.sessions || [])].sort((a, b) => {
        const aTime = Date.parse(normalizeRemoteDisplayString(a.lastEventAt) || normalizeRemoteDisplayString(a.createdAt)) || 0;
        const bTime = Date.parse(normalizeRemoteDisplayString(b.lastEventAt) || normalizeRemoteDisplayString(b.createdAt)) || 0;
        return bTime - aTime;
    });
}

function ensureRemoteSessionQuickList() {
    if (remoteSessionQuickList) return remoteSessionQuickList;
    if (!remoteChatHint?.parentElement) return null;
    let el = remoteChatHint.parentElement.querySelector('#remoteSessionQuickList');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'remoteSessionQuickList';
    el.className = 'remote-session-quick-list';
    remoteChatHint.insertAdjacentElement('afterend', el);
    return el;
}

function createLocalChatSession(title = '') {
    return {
        id: `local_chat_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
        title: String(title || '').trim() || t('chat.localSessionDefault'),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messages: [],
        history: [],
    };
}

function normalizeLocalChatSessions() {
    if (!Array.isArray(localChatSessions) || !localChatSessions.length) {
        localChatSessions = [createLocalChatSession()];
    }
    if (!selectedLocalChatSessionId || !localChatSessions.some((item) => item.id === selectedLocalChatSessionId)) {
        selectedLocalChatSessionId = localChatSessions[0].id;
    }
}

// localStorage 配額只有數 MB，但訊息會保留附件 base64；先限制持久化大小，超出就從最舊的附件開始丟影像。
const LOCAL_CHAT_PERSIST_LIMIT = 2 * 1024 * 1024;

function buildLocalChatPersistPayload(sessions = [], limit = LOCAL_CHAT_PERSIST_LIMIT) {
    const clone = sessions.map((session) => ({
        ...session,
        messages: (session.messages || []).map((message) => ({ ...message, imageDataUrl: '' })),
    }));
    // 每則訊息都會呼叫一次；先只序列化文字，避免把不會被保存的附件 base64 也整份 stringify。
    const baseJson = JSON.stringify(clone);
    if (baseJson.length >= limit) return baseJson;

    // data URL 只含 JSON 安全字元，長度可直接估算；從最新的工作階段與訊息開始回填附件直到預算用完。
    let room = limit - baseJson.length;
    const pairs = clone.map((session, index) => ({ session, source: sessions[index] }));
    pairs.sort((a, b) => new Date(b.session.updatedAt || 0).getTime() - new Date(a.session.updatedAt || 0).getTime());
    for (const { session, source } of pairs) {
        const messages = session.messages || [];
        for (let i = messages.length - 1; i >= 0; i--) {
            const image = source.messages?.[i]?.imageDataUrl || '';
            if (!image || image.length > room) continue;
            messages[i].imageDataUrl = image;
            room -= image.length;
        }
    }
    return JSON.stringify(clone);
}

function saveLocalChatSessions() {
    normalizeLocalChatSessions();
    try {
        localStorage.setItem('local_chat_sessions_v1', buildLocalChatPersistPayload(localChatSessions.slice(0, 24)));
        localStorage.setItem('selected_local_chat_session_id', selectedLocalChatSessionId || '');
    } catch (e) {
        // 同一個 origin 的配額可能被其他資料佔用；持久化失敗不可中斷對話流程。
        console.warn('Save local chat sessions failed', e);
    }
}

function loadLocalChatSessions() {
    try {
        const raw = JSON.parse(localStorage.getItem('local_chat_sessions_v1') || '[]');
        localChatSessions = Array.isArray(raw) ? raw.map((item) => ({
            id: String(item.id || ''),
            title: String(item.title || '').trim() || t('chat.localSessionDefault'),
            createdAt: item.createdAt || new Date().toISOString(),
            updatedAt: item.updatedAt || item.createdAt || new Date().toISOString(),
            messages: Array.isArray(item.messages) ? item.messages : [],
            history: Array.isArray(item.history) ? item.history : [],
        })).filter((item) => item.id) : [];
    } catch {
        localChatSessions = [];
    }
    normalizeLocalChatSessions();
    saveLocalChatSessions();
}

function getSortedLocalChatSessions() {
    normalizeLocalChatSessions();
    return [...localChatSessions].sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
}

function getActiveLocalChatSession() {
    normalizeLocalChatSessions();
    return localChatSessions.find((item) => item.id === selectedLocalChatSessionId) || localChatSessions[0] || null;
}

function touchLocalChatSession(sessionId = selectedLocalChatSessionId) {
    const session = localChatSessions.find((item) => item.id === sessionId);
    if (!session) return;
    session.updatedAt = new Date().toISOString();
    saveLocalChatSessions();
}

function invalidateLocalChatRequest(sessionId = '') {
    const requestContext = localChatRequestContext;
    if (requestContext?.sessionId !== sessionId || getActiveAbortController('local') !== requestContext.controller) return false;
    requestContext.invalidated = true;
    requestContext.stopPolling?.();
    if (requestContext.thinkingId) {
        removeThinking(requestContext.thinkingId);
        if (getThinkingIdForMode('local') === requestContext.thinkingId) {
            setThinkingIdForMode('local', '');
        }
    }
    requestContext.controller.abort();
    localChatRequestContext = null;
    setActiveAbortController(null, 'local');
    updateSendButtonState();
    return true;
}

function removeLocalChatSession(sessionId = '') {
    const targetId = String(sessionId || '').trim();
    if (!targetId || localChatSessions.length <= 1) return;
    invalidateLocalChatRequest(targetId);
    localChatSessions = localChatSessions.filter((item) => item.id !== targetId);
    if (!localChatSessions.length) {
        localChatSessions = [createLocalChatSession()];
    }
    if (selectedLocalChatSessionId === targetId || !localChatSessions.some((item) => item.id === selectedLocalChatSessionId)) {
        selectedLocalChatSessionId = localChatSessions[0].id;
    }
    saveLocalChatSessions();
    renderLocalSessionControls();
    renderLocalChatMessages();
    switchChatMode('local');
}

function ensureChatPendingStatusRow() {
    const header = document.querySelector('.chat-panel-header');
    if (!header?.parentElement) return null;
    let row = header.parentElement.querySelector('#chatPendingStatusRow');
    if (row) return row;
    row = document.createElement('div');
    row.id = 'chatPendingStatusRow';
    row.className = 'chat-pending-status-row';
    header.insertAdjacentElement('afterend', row);
    return row;
}

function getActiveAbortController(mode = activeChatMode) {
    return mode === 'remote' ? remoteChatAbortController : localChatAbortController;
}

function setActiveAbortController(controller, mode = activeChatMode) {
    if (mode === 'remote') {
        remoteChatAbortController = controller;
    } else {
        localChatAbortController = controller;
    }
    chatAbortController = controller;
}

function getThinkingIdForMode(mode = 'local') {
    return mode === 'remote' ? remoteThinkingId : localThinkingId;
}

function setThinkingIdForMode(mode = 'local', id = '') {
    if (mode === 'remote') {
        remoteThinkingId = id;
    } else {
        localThinkingId = id;
    }
}

function setRemotePendingRoles(nextRoles = {}) {
    remotePendingRoles = {
        local: !!nextRoles.local,
        remote: !!nextRoles.remote,
    };
}

function isModePending(mode = 'local') {
    return Boolean(mode === 'remote' ? remoteChatAbortController : localChatAbortController);
}

function updateChatModeBadges() {
    renderLocalSessionControls();
    updatePendingStatusRow();
}

function updateSendButtonState() {
    const iconSend = btnSend?.querySelector('.icon-send');
    const iconStop = btnSend?.querySelector('.icon-stop');
    const pending = isModePending(activeChatMode);
    btnSend?.classList.toggle('stop', pending);
    if (btnSend) btnSend.title = pending ? (currentLocale === 'en-US' ? 'Stop' : '停止') : t('chat.send');
    iconSend?.classList.toggle('hidden', pending);
    iconStop?.classList.toggle('hidden', !pending);
    updateChatModeBadges();
}

function updatePendingStatusRow() {
    const row = ensureChatPendingStatusRow();
    if (!row) return;
    const session = getActiveRemoteSession();
    const aiStatus = session?.aiStatus || {};
    const localBusy = isModePending('local') || remotePendingRoles.local || aiStatus.localAi === 'thinking';
    const remoteBusy = remotePendingRoles.remote || aiStatus.remoteAi === 'thinking';
    const localLabel = currentLocale === 'en-US' ? 'Local AI' : '本地 AI';
    const remoteLabel = currentLocale === 'en-US' ? 'Remote AI' : '遠端 AI';
    row.innerHTML = `
        <div class="chat-pending-pill local-pending-pill ${localBusy ? 'busy' : ''}">${escapeHtml(localLabel)}: ${escapeHtml(localBusy ? t('chat.pendingBusy') : t('chat.pendingIdle'))}</div>
        <div class="chat-pending-pill remote-pending-pill ${remoteBusy ? 'busy' : ''}">${escapeHtml(remoteLabel)}: ${escapeHtml(remoteBusy ? t('chat.pendingBusy') : t('chat.pendingIdle'))}</div>
    `;
}

function updateChatModelBadgeDisplay(lastStatus = null) {
    if (!chatModelBadge) return;
    const currentModel = lastStatus?.modelName || chatModelBadge.dataset.baseModel || '';
    const badgeText = currentModel || t('chat.modelBadge');
    chatModelBadge.textContent = badgeText;
    chatModelBadge.style.display = (lastStatus?.modelReady && currentModel) ? 'inline-block' : 'none';
    chatModelBadge.title = t('chat.switchModel');
}

function getMentionParticipants() {
    const session = getActiveRemoteSession();
    const candidates = [];
    const addCandidate = (name, role) => {
        const normalized = normalizeRemoteDisplayString(name).trim();
        if (!normalized) return;
        if (candidates.some((item) => item.name.toLowerCase() === normalized.toLowerCase())) return;
        candidates.push({ name: normalized, role });
    };

    addCandidate(remoteProfile?.agentName || remoteProfile?.machineName, 'Local AI');
    addCandidate(session?.peer?.userName, 'Remote User');
    addCandidate(session?.peer?.agentName, 'Remote AI');
    return candidates.filter((item) => item.name.toLowerCase() !== normalizeRemoteDisplayString(remoteProfile?.userName).trim().toLowerCase());
}

function hideMentionMenu() {
    activeMentionIndex = 0;
    mentionCandidates = [];
    mentionMenu?.classList.remove('visible');
    if (mentionMenu) mentionMenu.innerHTML = '';
}

function insertMention(name) {
    if (!chatInput) return;
    const value = chatInput.value;
    const cursor = chatInput.selectionStart;
    const before = value.slice(0, cursor);
    const after = value.slice(cursor);
    const match = before.match(/(^|\s)@([^\s@]*)$/);
    if (!match) return;
    const startIndex = cursor - match[0].length + match[1].length;
    chatInput.value = `${value.slice(0, startIndex)}@${name} ${after}`;
    const nextCursor = startIndex + name.length + 2;
    chatInput.setSelectionRange(nextCursor, nextCursor);
    chatInput.focus();
    hideMentionMenu();
}

function updateMentionMenu() {
    if (!chatInput || !mentionMenu) return;
    const before = chatInput.value.slice(0, chatInput.selectionStart);
    const match = before.match(/(^|\s)@([^\s@]*)$/);
    if (!match) {
        hideMentionMenu();
        return;
    }
    const keyword = String(match[2] || '').toLowerCase();
    mentionCandidates = getMentionParticipants().filter((item) => item.name.toLowerCase().includes(keyword));
    if (!mentionCandidates.length) {
        hideMentionMenu();
        return;
    }
    activeMentionIndex = Math.min(activeMentionIndex, mentionCandidates.length - 1);
    mentionMenu.innerHTML = mentionCandidates.map((item, index) => `
        <div class="mention-item ${index === activeMentionIndex ? 'active' : ''}" data-mention-name="${escapeHtml(item.name)}">
            <span>@${escapeHtml(item.name)}</span>
            <span class="mention-role">${escapeHtml(item.role)}</span>
        </div>
    `).join('');
    mentionMenu.classList.add('visible');
    mentionMenu.querySelectorAll('.mention-item').forEach((el) => {
        el.addEventListener('mousedown', (event) => {
            event.preventDefault();
            insertMention(el.dataset.mentionName);
        });
    });
}

function getActiveRemoteSession() {
    const sessions = remoteState.sessions || [];
    return sessions.find((session) => session.id === selectedRemoteSessionId) || null;
}

function normalizeRemoteDisplayString(value = '') {
    return typeof value === 'string' ? value : '';
}

function getSecondsRemaining(isoTime = '') {
    const target = Date.parse(normalizeRemoteDisplayString(isoTime));
    if (!Number.isFinite(target)) return 0;
    return Math.max(0, Math.ceil((target - Date.now()) / 1000));
}

function formatRemoteCountdown(isoTime = '') {
    const seconds = getSecondsRemaining(isoTime);
    return seconds > 0 ? t('remote.inviteCountdown', { seconds }) : '';
}

function getRemoteStatusText(session = null) {
    if (!session) return t('remote.disconnected');
    if (session.status === 'active') return t('remote.connected');
    if (session.status === 'pending_approval') {
        const countdown = formatRemoteCountdown(session.pendingExpiresAt);
        return countdown ? `${t('remote.pending')} · ${countdown}` : t('remote.pending');
    }
    if (session.bannedUntil && getSecondsRemaining(session.bannedUntil) > 0) {
        return t('remote.bannedRemaining', { seconds: getSecondsRemaining(session.bannedUntil) });
    }
    return t('remote.disconnected');
}

function isContainerPinnedToBottom(container) {
    const threshold = 24;
    if (!container) return true;
    return container.scrollTop + container.clientHeight >= container.scrollHeight - threshold;
}

function getRemoteConnectButtonText(session = null) {
    if (!session) return t('remote.connect');
    if (session.status === 'pending_approval') return t('remote.cancelConnect');
    if (session.status === 'active') return t('remote.disconnect');
    return t('remote.connect');
}

function buildRemoteHintText(session = null) {
    if (!session) return t('remote.waitingHint');
    const host = normalizeRemoteDisplayString(session.peer?.ip) || normalizeRemoteDisplayString(session.host);
    const machine = normalizeRemoteDisplayString(session.peer?.machineName) || normalizeRemoteDisplayString(session.host);
    const user = normalizeRemoteDisplayString(session.peer?.userName);

    if (session.status === 'pending_approval') {
        const countdown = formatRemoteCountdown(session.pendingExpiresAt);
        return `${t('remote.connectingTo', { host })} ${t('remote.waitingResponse')}${countdown ? ` · ${countdown}` : ''}`;
    }
    if (session.disconnectReason === 'timed_out') {
        return t('remote.invitationTimeout');
    }
    if (session.disconnectReason === 'remote_cancelled') {
        return t('remote.peerCancelledInvitation');
    }
    if (session.disconnectReason === 'local_cancelled') {
        return t('remote.invitationCancelled');
    }
    if (session.bannedUntil && getSecondsRemaining(session.bannedUntil) > 0) {
        return t('remote.bannedRemaining', { seconds: getSecondsRemaining(session.bannedUntil) });
    }
    return `${machine} / ${user} / ${host}`;
}

function syncRemoteProfileDirty(isDirty = remoteProfileDirty) {
    remoteProfileDirty = Boolean(isDirty);
    if (btnSaveRemoteProfile) {
        btnSaveRemoteProfile.disabled = !remoteProfileDirty;
    }
}

function isRemoteProfileEditing() {
    return document.activeElement === remoteAgentNameInput || document.activeElement === remoteUserNameInput;
}

function updateRemoteToolbarToggle() {
    if (!remoteChatToolbar || !btnRemoteToolbarToggle) return;
    remoteChatToolbar.classList.toggle('collapsed', remoteToolbarCollapsed);
    btnRemoteToolbarToggle.setAttribute('aria-expanded', String(!remoteToolbarCollapsed));
    btnRemoteToolbarToggle.textContent = `${t('remote.connectionSettings')} ${remoteToolbarCollapsed ? '▼' : '▲'}`;
}

function toggleRemoteToolbar() {
    remoteToolbarCollapsed = !remoteToolbarCollapsed;
    localStorage.setItem('remote_toolbar_collapsed', remoteToolbarCollapsed ? '1' : '0');
    updateRemoteToolbarToggle();
}

function switchChatMode(mode) {
    activeChatMode = mode === 'remote' ? 'remote' : 'local';
    hideMentionMenu();
    localChatPane?.classList.toggle('active', activeChatMode === 'local');
    remoteChatPane?.classList.toggle('active', activeChatMode === 'remote');
    if (btnChalkAttach) btnChalkAttach.style.display = activeChatMode === 'local' ? '' : 'none';
    if (btnClearChat) btnClearChat.style.display = activeChatMode === 'local' ? '' : 'none';
    btnRemoteAttachFile?.classList.toggle('visible', activeChatMode === 'remote');
    btnDisconnectRemote?.classList.toggle('visible', activeChatMode === 'remote');
    if (btnClearChat) btnClearChat.title = t('chat.clear');
    chatInput.placeholder = activeChatMode === 'local'
        ? t('chat.placeholder')
        : (getActiveRemoteSession()
            ? `${t('remote.connected')} - ${normalizeRemoteDisplayString(getActiveRemoteSession()?.peer?.machineName) || normalizeRemoteDisplayString(getActiveRemoteSession()?.host)}`
            : t('remote.waitingHint'));
    if (activeChatMode === 'local') {
        renderLocalSessionControls();
        renderLocalChatMessages();
    }
    updateSendButtonState();
}

function renderRemotePopup() {
    const pending = remoteState.pendingApprovals?.[0];
    if (!pending) {
        pendingRemoteRequestId = '';
        if (remoteRequestTimeout) remoteRequestTimeout.textContent = '';
        remoteRequestOverlay?.classList.remove('visible');
        return;
    }

    pendingRemoteRequestId = normalizeRemoteDisplayString(pending.id);
    remoteRequestTitle.textContent = t('remote.requestTitle');
    remoteRequestSummary.textContent = t('remote.requestSummary');
    remoteRequestDetails.textContent = t('remote.connectDetails', {
        machineName: normalizeRemoteDisplayString(pending.machineName) || 'Unknown',
        userName: normalizeRemoteDisplayString(pending.userName) || 'Unknown',
        agentName: normalizeRemoteDisplayString(pending.agentName) || 'Unknown',
        ip: normalizeRemoteDisplayString(pending.ip) || normalizeRemoteDisplayString(pending.host) || 'Unknown',
    });
    if (remoteRequestTimeout) {
        remoteRequestTimeout.textContent = formatRemoteCountdown(pending.pendingExpiresAt);
    }
    remoteRequestOverlay?.classList.add('visible');
}

function formatRemoteSender(message = {}) {
    if (message.senderType === 'system') return 'System';
    return normalizeRemoteDisplayString(message.senderLabel) || (message.senderType === 'ai' ? (currentLocale === 'en-US' ? 'AI' : 'AI') : (currentLocale === 'en-US' ? 'User' : '使用者'));
}

function shouldRenderRemoteMessage(message = {}) {
    if (!message || message.type !== 'chat_message') return true;
    if (message.target !== 'remote-ai') return true;
    return message.senderType !== 'ai';
}

function buildRemoteRenderSignature(session = null) {
    if (!session) return 'no-session';
    const lastMessage = Array.isArray(session.messages) && session.messages.length > 0 ? session.messages[session.messages.length - 1] : null;
    return [
        normalizeRemoteDisplayString(session.id),
        normalizeRemoteDisplayString(session.status),
        session.messages?.length || 0,
        normalizeRemoteDisplayString(lastMessage?.id),
        normalizeRemoteDisplayString(session.aiStatus?.localAi),
        normalizeRemoteDisplayString(session.aiStatus?.remoteAi),
        normalizeRemoteDisplayString(session.aiStatus?.updatedAt),
    ].join('|');
}

function renderRemoteMessages() {
    if (!remoteChatMessages) return;
    const shouldStick = isContainerPinnedToBottom(remoteChatMessages);
    const previousScrollTop = remoteChatMessages.scrollTop;
    remoteChatMessages.innerHTML = '';
    const session = getActiveRemoteSession();
    if (!session) {
        const empty = document.createElement('div');
        empty.className = 'log-empty';
        empty.textContent = t('remote.waitingHint');
        remoteChatMessages.appendChild(empty);
        return;
    }

    session.messages.forEach((message) => {
        if (message.type === 'chalkboard_state') {
            if (message.direction === 'incoming') applyRemoteChalkboardState(message, session.id);
            return;
        }
        if (!shouldRenderRemoteMessage(message)) {
            return;
        }
        const remoteText = message.type === 'screen_share'
            ? (typeof message.caption === 'string' && message.caption ? message.caption : (currentLocale === 'en-US' ? 'Screen image sent' : '已傳送畫面'))
            : (typeof message.text === 'string' ? message.text : '');
        const chalkControl = message.type === 'chat_message' ? extractChalkboardControlFromReply(remoteText || '') : { displayText: remoteText, draft: null };
        const suggestionControl = message.type === 'chat_message'
            ? extractSuggestionsFromReply(chalkControl.displayText || remoteText || '')
            : { displayText: chalkControl.displayText || remoteText, suggestions: [] };
        const actionDirectives = message.type === 'chat_message'
            ? extractActionDirectivesFromReply(suggestionControl.displayText || chalkControl.displayText || remoteText || '')
            : [];
        const remoteAutoDraft = chalkControl.draft || buildAutoChalkboardDraft('', chalkControl.displayText || remoteText || '');
        if (remoteAutoDraft && !appliedRemoteDraftMessageIds.has(message.id)) {
            appliedRemoteDraftMessageIds.add(message.id);
            applyAgentChalkboardDraft(remoteAutoDraft, {
                actorScope: message.direction === 'incoming' ? 'remote' : 'local',
                remoteSessionId: session.id,
            });
        }
        appendChatBubble(
            message.senderType === 'system' ? 'system' : (message.senderType === 'ai' ? 'ai' : 'user'),
            (suggestionControl.displayText || chalkControl.displayText || remoteText)
                .replace(/\[(?:ACTION\s*[:=]\s*|Action\s*=\s*).*?\]/gs, '')
                .trim(),
            suggestionControl.suggestions,
            {
                container: remoteChatMessages,
                senderLabel: formatRemoteSender(message),
                actorScope: message.direction === 'incoming' ? 'remote' : 'local',
                forceSystem: message.senderType === 'system',
                imageDataUrl: message.type === 'screen_share' ? message.imageDataUrl : '',
            }
        );
        if (message.senderType === 'ai' && actionDirectives.length > 0) {
            appendRemoteDirectiveConsent(session, message, actionDirectives);
        }
    });







    if (session.status === 'disconnected') {
        appendChatBubble('system', t('remote.peerDisconnected'), [], {
            container: remoteChatMessages,
            forceSystem: true,
        });
    }
    if (getThinkingIdForMode('remote')) {
        appendThinking(remoteChatMessages, getThinkingIdForMode('remote'));
    }
    remoteChatMessages.scrollTop = shouldStick
        ? remoteChatMessages.scrollHeight
        : previousScrollTop;
}

function addLocalSessionMessage(role, text, suggestions = [], options = {}) {
    const session = options.localChatSessionId
        ? localChatSessions.find((item) => item.id === options.localChatSessionId)
        : getActiveLocalChatSession();
    if (!session) return;
    if (role === 'user' && (!session.messages.length || /^(?:本機對話|Local Chat)(?:\s+\d+)?$/i.test((session.title || '').trim()))) {
        session.title = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 18) || session.title;
    }
    session.messages.push({
        id: `local_msg_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
        role,
        text,
        suggestions: Array.isArray(suggestions) ? suggestions : [],
        pendingActions: Array.isArray(options.pendingActions) ? options.pendingActions : [],
        senderLabel: options.senderLabel || '',
        forceSystem: !!options.forceSystem,
        imageDataUrl: normalizeImageDataUrl(options.imageDataUrl),
        createdAt: new Date().toISOString(),
    });
    session.messages = session.messages.slice(-120);
    touchLocalChatSession(session.id);
    if (activeChatMode === 'local') {
        renderLocalSessionControls();
    }
}

function renderLocalChatMessages() {
    if (!chatMessages) return;
    const shouldStick = isContainerPinnedToBottom(chatMessages);
    const previousScrollTop = chatMessages.scrollTop;
    chatMessages.innerHTML = '';
    const session = getActiveLocalChatSession();
    (session?.messages || []).forEach((message) => {
        appendChatBubble(message.role, message.text, message.suggestions || [], {
            container: chatMessages,
            senderLabel: message.senderLabel || '',
            forceSystem: !!message.forceSystem,
            imageDataUrl: message.imageDataUrl || '',
            pendingActions: message.pendingActions || [],
            localChatSessionId: session.id,
            fromRender: true,
        });
    });
    if (getThinkingIdForMode('local')) {
        appendThinking(chatMessages, getThinkingIdForMode('local'));
    }
    chatMessages.scrollTop = shouldStick ? chatMessages.scrollHeight : previousScrollTop;
}

function renderLocalSessionControls() {
    if (!localChatTabs) return;
    const sessions = getSortedLocalChatSessions();
    localChatTabs.innerHTML = sessions.map((session) => {
        const isSelected = session.id === selectedLocalChatSessionId;
        const isActive = activeChatMode === 'local' && isSelected;
        const activeClass = isActive ? 'active' : '';
        const pendingClass = isSelected && isModePending('local') ? 'pending' : '';
        const canClose = sessions.length > 1;
        let displayTitle = (session.title || '').trim();
        const m = displayTitle.match(/^(?:本機對話|Local Chat)(?:\s+(\d+))?$/i);
        if (m) {
            const num = m[1] ? ` ${m[1]}` : '';
            displayTitle = `${t('chat.localSessionDefault')}${num}`;
        }
        const title = escapeHtml(displayTitle || t('chat.localSessionDefault'));
        return `
            <button type="button" class="chat-mode-tab local-chat-tab ${activeClass} ${pendingClass}" data-chat-mode="local" data-local-session-id="${escapeHtml(session.id)}">
                <span class="local-chat-tab-title">${title}</span>
                ${canClose ? `<span class="local-chat-tab-close" data-local-close-id="${escapeHtml(session.id)}" title="Close">×</span>` : ''}
            </button>
        `;
    }).join('');
    const remoteBtn = chatModeTabs?.querySelector('.chat-mode-tab[data-chat-mode="remote"]');
    if (remoteBtn) {
        remoteBtn.classList.toggle('active', activeChatMode === 'remote');
        remoteBtn.classList.toggle('pending', isModePending('remote'));
        remoteBtn.textContent = t('remote.remoteTab');
    }
}

async function saveSharedImage(imageDataUrl) {
    const normalizedImage = normalizeImageDataUrl(imageDataUrl);
    if (!normalizedImage) {
        addUILog(t('remote.screenFailed', { error: 'Invalid image data' }), 'error');
        return;
    }
    const data = await api('/api/remote/save-image-file', {
        method: 'POST',
        body: { imageDataUrl: normalizedImage }
    });
    if (data.success) {
        addUILog(t('remote.imageSaved', { fileName: data.fileName || data.filePath }), 'success');
    } else if (!data.cancelled) {
        addUILog(t('remote.screenFailed', { error: data.error || 'unknown' }), 'error');
    }
}

function renderRemoteSessionControls() {
    if (!remoteSessionSelect) return;
    const sessions = getSortedRemoteSessions();
    if (selectedRemoteSessionId && !sessions.some((item) => item.id === selectedRemoteSessionId)) {
        selectedRemoteSessionId = '';
    }
    if (!selectedRemoteSessionId) {
        selectedRemoteSessionId = sessions.find((item) => item.status === 'active')?.id || sessions[0]?.id || '';
    }
    localStorage.setItem('selected_remote_session_id', selectedRemoteSessionId || '');
    const sessionListMarkup = sessions.length
        ? sessions.map((session) => {
            const peerUser = session.peer?.userName ? ` / ${session.peer.userName}` : '';
            const label = `${session.peer?.machineName || session.host || session.id}${peerUser} · ${getRemoteStatusText(session)}`;
            return `<option value="${escapeHtml(session.id)}" ${session.id === selectedRemoteSessionId ? 'selected' : ''}>${escapeHtml(label)}</option>`;
        }).join('')
        : '<option value="">No session</option>';
    const chipListMarkup = sessions.map((session) => {
        const activeClass = session.id === selectedRemoteSessionId ? 'active' : '';
        const pendingClass = session.status === 'pending_approval' ? 'pending' : '';
        const canClose = session.status !== 'active';
        const label = session.peer?.machineName || session.host || session.id;
        return `
                <button type="button" class="remote-session-chip ${activeClass} ${pendingClass}" data-session-id="${escapeHtml(session.id)}">
                    <span class="remote-session-chip-title">${escapeHtml(label)}</span>
                    ${canClose ? `<span class="remote-session-chip-close" data-remote-close-id="${escapeHtml(session.id)}" title="Close">×</span>` : ''}
                </button>
            `;
    }).join('');
    // 每 2 秒輪詢都會呼叫；清單未變就跳過重建，避免關閉使用者正在操作的下拉選單並重綁事件。
    const listSignature = [currentLocale, selectedRemoteSessionId, sessionListMarkup, chipListMarkup].join('\n');
    const quickListEl = ensureRemoteSessionQuickList();
    if (listSignature !== lastRemoteSessionListSignature) {
        lastRemoteSessionListSignature = listSignature;
        remoteSessionSelect.innerHTML = sessionListMarkup;
        if (quickListEl) {
            quickListEl.innerHTML = chipListMarkup;
            quickListEl.querySelectorAll('.remote-session-chip').forEach((button) => {
                button.addEventListener('click', () => {
                    selectedRemoteSessionId = button.dataset.sessionId || '';
                    localStorage.setItem('selected_remote_session_id', selectedRemoteSessionId || '');
                    renderRemoteSessionControls();
                    switchChatMode('remote');
                });
            });
            quickListEl.querySelectorAll('[data-remote-close-id]').forEach((closeBtn) => {
                closeBtn.addEventListener('click', async (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    await deleteRemoteSessionTab(closeBtn.dataset.remoteCloseId || '');
                });
            });
        }
    }
    const activeSession = getActiveRemoteSession();
    remoteSessionStatus.textContent = getRemoteStatusText(activeSession);
    remoteChatHint.textContent = buildRemoteHintText(activeSession);
    if (btnRemoteConnect) btnRemoteConnect.textContent = getRemoteConnectButtonText(activeSession);
    if (btnShareScreen) btnShareScreen.disabled = !activeSession || activeSession.status !== 'active';
    btnDisconnectRemote?.classList.toggle('visible', activeChatMode === 'remote');
    updateChatModelBadgeDisplay(window.__lastLLMStatus || null);
    updatePendingStatusRow();
    const renderSignature = buildRemoteRenderSignature(activeSession);
    if (renderSignature !== lastRemoteRenderSignature) {
        lastRemoteRenderSignature = renderSignature;
        renderRemoteMessages();
    }
}

async function loadRemoteProfileAndState() {
    const requestSeq = ++remoteStateRequestSeq;
    const previousSessions = new Map((remoteState.sessions || []).map((session) => [session.id, session]));
    const since = lastRemoteStateTick ? `?since=${lastRemoteStateTick}` : '';
    const data = await api(`/api/remote/state${since}`);
    if (requestSeq !== remoteStateRequestSeq) return;
    if (!data.success) return;
    lastRemoteStateTick = data.tick;
    // 版本號未變時後端只回版本號；整份 session 與訊息（含截圖）都不必重新套用。
    if (data.unchanged) return;
    remoteState = data;
    remoteProfile = data.profile;
    pruneRemovedRemoteChalkboardSessions(previousSessions, remoteState.sessions);
    (remoteState.sessions || []).forEach((session) => {
        const wasDisconnected = previousSessions.get(session.id)?.status === 'disconnected';
        if (session.status !== 'disconnected' || wasDisconnected || notifiedRemoteDisconnectSessionIds.has(session.id)) return;
        notifiedRemoteDisconnectSessionIds.add(session.id);
        const peerName = session.peer?.machineName || session.peer?.userName || session.host || '';
        const text = peerName ? `${t('remote.peerDisconnected')}：${peerName}` : t('remote.peerDisconnected');
        appendChatBubble('system', text, [], {
            container: activeChatMode === 'remote' ? remoteChatMessages : chatMessages,
            forceSystem: true,
        });
    });
    if (!remoteProfileDirty && !isRemoteProfileEditing() && remoteAgentNameInput) {
        remoteAgentNameInput.value = data.profile?.agentName || '';
    }
    if (!remoteProfileDirty && !isRemoteProfileEditing() && remoteUserNameInput) {
        remoteUserNameInput.value = data.profile?.userName || '';
    }
    syncRemoteProfileDirty(remoteProfileDirty);
    renderRemoteSessionControls();
    renderRemotePopup();
    const activeSession = getActiveRemoteSession();
    if (activeSession?.status === 'active' && !remoteSessionsOpenedOnChalkboard.has(activeSession.id)) {
        remoteSessionsOpenedOnChalkboard.add(activeSession.id);
        openTab('chalkboard');
        if (activeSession.direction === 'outgoing' && chalkboardState.hasUserContent) {
            scheduleRemoteChalkboardSync(true);
        }
    }
}

function resolveRemoteTargets(messageText = '') {
    const names = getMentionParticipants();
    const lowerText = String(messageText || '').toLowerCase();
    const targets = new Set();
    names.forEach((item) => {
        if (!lowerText.includes(`@${item.name.toLowerCase()}`)) return;
        if (item.role === 'Remote AI') targets.add('remote-ai');
        if (item.role === 'Local AI') targets.add('local-ai');
        if (item.role === 'Remote User') targets.add('remote-user');
    });
    if (!targets.size) {
        const mentionsPeerMachine = /(\u5c0d\u65b9|\u9060\u7aef|remote|peer|\u53e6\u4e00\u53f0|\u5225\u53f0)/i.test(lowerText);
        const isHardwareQuestion = /(this pc|my pc|local machine|free space|disk space|\u78c1\u789f|\u786c\u789f|\u5bb9\u91cf|\u5269\u9918\u7a7a\u9593|ram|\u8a18\u61b6\u9ad4|cpu|gpu)/i.test(lowerText);
        if (isHardwareQuestion && !mentionsPeerMachine) {
            targets.add('local-ai');
            return [...targets];
        }
        const asksOwnMachine = /(自己|本機|本地|我的電腦|我這台|this pc|my pc|local machine|free space|disk space|磁碟|硬碟|容量|剩餘空間|ram|記憶體|cpu|gpu)/i.test(lowerText)
            && !/(對方|遠端|remote|peer|另一台|別台)/i.test(lowerText);
        if (/(只問|只叫|only|just).{0,8}(遠端|remote)/i.test(lowerText)) {
            targets.add('remote-ai');
        } else if (/(只問|只叫|only|just).{0,8}(本地|本機|local)/i.test(lowerText)) {
            targets.add('local-ai');
        } else if (asksOwnMachine) {
            targets.add('local-ai');
        } else {
            targets.add('local-ai');
            targets.add('remote-ai');
        }
    }
    return [...targets];
}

/**
 * Debounce utility
 */
function debounce(fn, delay) {
    let timer = null;
    return function (...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
    };
}

function markChalkboardUserContent(hasContent = true) {
    chalkboardState.hasUserContent = Boolean(hasContent);
    const page = chalkboardState.pages[chalkboardState.activePageIndex];
    if (page) {
        page.hasUserContent = chalkboardState.hasUserContent;
        page.hasInteracted = chalkboardState.hasInteracted;
    }
    syncChalkboardUI();
    if (hasContent || chalkboardState.hasInteracted) {
        scheduleRemoteChalkboardSync(Boolean(hasContent));
    }
}

function buildChalkboardChatAttachment() {
    // `hasUserContent` is intentionally not the gate here. It can be false after
    // undo/page restore even though the user is looking at a valid board. Once the
    // board has been activated, the Attach toggle must export what is on screen.
    if (!chalkboardCanvas || !chalkboardState.ctx || !chalkboardState.hasInteracted) {
        return null;
    }

    // The drawing canvas is transparent outside the actual ink.  Sending the whole
    // board as JPEG made fine chalk marks blurry and left the vision model looking
    // at mostly empty background. Crop to the meaningful area before export.
    const sourceCtx = chalkboardCanvas.getContext('2d', { willReadFrequently: true });
    if (!sourceCtx) return null;
    const sourceWidth = chalkboardCanvas.width;
    const sourceHeight = chalkboardCanvas.height;
    let left = sourceWidth;
    let top = sourceHeight;
    let right = -1;
    let bottom = -1;
    try {
        const pixels = sourceCtx.getImageData(0, 0, sourceWidth, sourceHeight).data;
        // Sample every two pixels; this keeps the operation responsive on 4K boards
        // while preserving a generous padding around thin strokes.
        for (let y = 0; y < sourceHeight; y += 2) {
            for (let x = 0; x < sourceWidth; x += 2) {
                if (pixels[((y * sourceWidth) + x) * 4 + 3] < 16) continue;
                left = Math.min(left, x);
                top = Math.min(top, y);
                right = Math.max(right, x + 2);
                bottom = Math.max(bottom, y + 2);
            }
        }
    } catch {
        // Canvas readback can be blocked in unusual browser contexts. Fall back to
        // the full board rather than silently dropping the attachment.
        left = 0;
        top = 0;
        right = sourceWidth;
        bottom = sourceHeight;
    }

    if (right < left || bottom < top) return null;
    const padding = Math.round(Math.min(sourceWidth, sourceHeight) * 0.035);
    left = Math.max(0, left - padding);
    top = Math.max(0, top - padding);
    right = Math.min(sourceWidth, right + padding);
    bottom = Math.min(sourceHeight, bottom + padding);
    const cropWidth = Math.max(1, right - left);
    const cropHeight = Math.max(1, bottom - top);
    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(cropWidth, cropHeight));
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = Math.max(1, Math.round(cropWidth * scale));
    exportCanvas.height = Math.max(1, Math.round(cropHeight * scale));
    const exportCtx = exportCanvas.getContext('2d');
    if (!exportCtx) return null;

    exportCtx.fillStyle = '#173b2f';
    exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    exportCtx.imageSmoothingEnabled = true;
    exportCtx.imageSmoothingQuality = 'high';
    exportCtx.drawImage(chalkboardCanvas, left, top, cropWidth, cropHeight, 0, 0, exportCanvas.width, exportCanvas.height);

    return {
        // PNG avoids JPEG artefacts that make handwriting and small chalk labels
        // unreadable to vision models.
        mimeType: 'image/png',
        dataUrl: exportCanvas.toDataURL('image/png'),
        width: exportCanvas.width,
        height: exportCanvas.height
    };
}

function buildRemoteChalkboardPayload(hasContent = true) {
    if (!chalkboardCanvas || !chalkboardState.ctx) return null;

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = chalkboardCanvas.width;
    exportCanvas.height = chalkboardCanvas.height;
    const exportCtx = exportCanvas.getContext('2d');
    if (!exportCtx) return null;

    exportCtx.fillStyle = '#173b2f';
    exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    if (hasContent) {
        exportCtx.drawImage(chalkboardCanvas, 0, 0);
    }

    return {
        imageDataUrl: exportCanvas.toDataURL('image/png'),
        width: exportCanvas.width,
        height: exportCanvas.height,
        hasContent,
    };
}

function scheduleRemoteChalkboardSync(hasContent = true) {
    if (suppressRemoteChalkboardSync) return;
    const session = getActiveRemoteSession();
    if (!session || session.status !== 'active') return;
    if (remoteChalkboardSyncTimer) clearTimeout(remoteChalkboardSyncTimer);
    remoteChalkboardSyncTimer = setTimeout(() => {
        remoteChalkboardSyncTimer = null;
        if (isChalkboardInteractionBusy()) {
            scheduleRemoteChalkboardSync(chalkboardState.hasUserContent);
            return;
        }
        sendRemoteChalkboardSnapshot(hasContent);
    }, 1000);
}

async function sendRemoteChalkboardSnapshot(hasContent = true) {
    const session = getActiveRemoteSession();
    const payload = buildRemoteChalkboardPayload(hasContent);
    if (!session || !payload) return;
    try {
        await api(`/api/remote/session/${session.id}/chalkboard-sync`, {
            method: 'POST',
            body: {
                ...payload,
                senderLabel: remoteProfile?.userName || '',
                caption: currentLocale === 'en-US' ? 'Chalkboard updated' : 'Chalkboard 已更新',
            }
        });
    } catch (error) {
        console.warn('[Remote Chalkboard] sync failed:', error.message);
    }
}

function pruneRemovedRemoteChalkboardSessions(previousSessions, sessions) {
    const liveSessionIds = new Set((sessions || []).map((session) => session.id));
    const removedSessionIds = new Set([...previousSessions.keys()].filter((sessionId) => !liveSessionIds.has(sessionId)));
    removedSessionIds.forEach((sessionId) => {
        appliedRemoteChalkboardRevisions.delete(sessionId);
        remoteChalkboardLoadTokens.delete(sessionId);
        loadingRemoteChalkboardMessageIds.delete(sessionId);
        appliedRemoteChalkboardMessageIds.delete(sessionId);
        remoteSessionsOpenedOnChalkboard.delete(sessionId);
        notifiedRemoteDisconnectSessionIds.delete(sessionId);
    });
    if (!queuedRemoteChalkboardMessage || !removedSessionIds.has(queuedRemoteChalkboardMessage.sessionId)) return;
    queuedRemoteChalkboardMessage = null;
    if (remoteChalkboardApplyTimer) clearTimeout(remoteChalkboardApplyTimer);
    remoteChalkboardApplyTimer = null;
}

function getRemoteChalkboardMessageIds(store, sessionKey) {
    let ids = store.get(sessionKey);
    if (!ids) {
        ids = new Set();
        store.set(sessionKey, ids);
    }
    return ids;
}

function deleteRemoteChalkboardMessageId(store, sessionKey, messageId) {
    const ids = store.get(sessionKey);
    if (!ids) return;
    ids.delete(messageId);
    if (ids.size === 0) store.delete(sessionKey);
}

function applyRemoteChalkboardState(message = {}, sessionId = selectedRemoteSessionId) {
    const sessionKey = String(sessionId || '');
    if (
        !message?.id ||
        !sessionKey ||
        appliedRemoteChalkboardMessageIds.get(sessionKey)?.has(message.id) ||
        loadingRemoteChalkboardMessageIds.get(sessionKey)?.has(message.id)
    ) return;
    const revision = Number(message.revision) || 0;
    if (revision > 0 && revision <= (appliedRemoteChalkboardRevisions.get(sessionKey) || 0)) return;
    const imageDataUrl = normalizeImageDataUrl(message.imageDataUrl);
    if (!imageDataUrl) return;
    if (isChalkboardInteractionBusy()) {
        const queuedRevision = Number(queuedRemoteChalkboardMessage?.message?.revision) || 0;
        if (queuedRemoteChalkboardMessage?.sessionId === sessionKey && revision > 0 && revision <= queuedRevision) return;
        queuedRemoteChalkboardMessage = { message, sessionId: sessionKey };
        scheduleQueuedRemoteChalkboardApply();
        return;
    }

    getRemoteChalkboardMessageIds(loadingRemoteChalkboardMessageIds, sessionKey).add(message.id);
    const loadToken = ++remoteChalkboardLoadToken;
    remoteChalkboardLoadTokens.set(sessionKey, loadToken);
    const img = new Image();
    const releaseLoadingId = () => deleteRemoteChalkboardMessageId(loadingRemoteChalkboardMessageIds, sessionKey, message.id);
    img.onerror = releaseLoadingId;
    img.onload = () => {
        releaseLoadingId();
        if (remoteChalkboardLoadTokens.get(sessionKey) !== loadToken || selectedRemoteSessionId !== sessionKey) return;
        if (isChalkboardInteractionBusy()) {
            queuedRemoteChalkboardMessage = { message, sessionId: sessionKey };
            scheduleQueuedRemoteChalkboardApply();
            return;
        }
        openTab('chalkboard');
        const applyImage = (attempt = 0) => {
            if (remoteChalkboardLoadTokens.get(sessionKey) !== loadToken || selectedRemoteSessionId !== sessionKey) return;
            if (isChalkboardInteractionBusy()) {
                queuedRemoteChalkboardMessage = { message, sessionId: sessionKey };
                scheduleQueuedRemoteChalkboardApply();
                return;
            }
            if (!chalkboardState.ctx || chalkboardState.cssWidth <= 0 || chalkboardState.cssHeight <= 0) {
                if (attempt < 8) setTimeout(() => applyImage(attempt + 1), 120);
                return;
            }
            invalidateAgentChalkboardDrafts();
            suppressRemoteChalkboardSync = true;
            try {
                cancelPendingChalkPreview(false);
                hidePendingTextBox();
                clearSelectionBox();
                chalkboardState.hasInteracted = true;
                chalkboardState.hintDrawn = true;
                pushChalkHistory(null, { preserveFuture: true });
                clearChalkboardSurface();
                chalkboardState.ctx.drawImage(img, 0, 0, chalkboardState.cssWidth, chalkboardState.cssHeight);
                chalkboardState.hasUserContent = message.hasContent !== false;
                syncChalkboardUI();
                if (revision > 0) {
                    appliedRemoteChalkboardRevisions.set(sessionKey, Math.max(revision, appliedRemoteChalkboardRevisions.get(sessionKey) || 0));
                } else {
                    getRemoteChalkboardMessageIds(appliedRemoteChalkboardMessageIds, sessionKey).add(message.id);
                }
                showChalkboardFloatHint(currentLocale === 'en-US' ? 'Remote Chalkboard updated' : '遠端 Chalkboard 已同步');
            } finally {
                suppressRemoteChalkboardSync = false;
            }
        };
        applyImage(0);
    };
    img.src = imageDataUrl;
}

function isChalkboardInteractionBusy() {
    return Boolean(
        chalkboardState.drawing ||
        chalkboardState.pendingShapePreview ||
        chalkboardState.textManipulation ||
        chalkboardState.pendingText ||
        chalkboardState.pendingImage
    );
}

function scheduleQueuedRemoteChalkboardApply() {
    if (remoteChalkboardApplyTimer) clearTimeout(remoteChalkboardApplyTimer);
    remoteChalkboardApplyTimer = setTimeout(() => {
        remoteChalkboardApplyTimer = null;
        if (isChalkboardInteractionBusy()) {
            scheduleQueuedRemoteChalkboardApply();
            return;
        }
        const pending = queuedRemoteChalkboardMessage;
        queuedRemoteChalkboardMessage = null;
        if (pending) applyRemoteChalkboardState(pending.message, pending.sessionId);
    }, 1000);
}

function getNormalizedRect(start, end) {
    const left = Math.max(0, Math.min(start.x, end.x));
    const top = Math.max(0, Math.min(start.y, end.y));
    const right = Math.min(chalkboardState.cssWidth, Math.max(start.x, end.x));
    const bottom = Math.min(chalkboardState.cssHeight, Math.max(start.y, end.y));
    return {
        left,
        top,
        width: Math.max(1, right - left),
        height: Math.max(1, bottom - top)
    };
}

function syncSelectionBox() {
    if (!chalkSelectionBox || !chalkboardState.selectionRect) {
        chalkSelectionBox?.classList.remove('visible');
        return;
    }

    const rect = chalkboardState.selectionRect;
    chalkSelectionBox.style.left = `${rect.left}px`;
    chalkSelectionBox.style.top = `${rect.top}px`;
    chalkSelectionBox.style.width = `${rect.width}px`;
    chalkSelectionBox.style.height = `${rect.height}px`;
    chalkSelectionBox.classList.add('visible');
}

function clearSelectionBox() {
    chalkboardState.selectionRect = null;
    chalkSelectionBox?.classList.remove('visible');
}

function getSelectionCanvas() {
    const rect = chalkboardState.selectionRect;
    if (!rect || !chalkboardCanvas) return null;

    const scaleX = chalkboardState.cssWidth > 0 ? (chalkboardCanvas.width / chalkboardState.cssWidth) : 1;
    const scaleY = chalkboardState.cssHeight > 0 ? (chalkboardCanvas.height / chalkboardState.cssHeight) : 1;
    const sourceX = Math.max(0, Math.round(rect.left * scaleX));
    const sourceY = Math.max(0, Math.round(rect.top * scaleY));
    const sourceWidth = Math.max(1, Math.round(rect.width * scaleX));
    const sourceHeight = Math.max(1, Math.round(rect.height * scaleY));
    const canvas = document.createElement('canvas');
    canvas.width = sourceWidth;
    canvas.height = sourceHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(
        chalkboardCanvas,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        0,
        0,
        canvas.width,
        canvas.height
    );
    return canvas;
}

async function writeCanvasToClipboard(canvas) {
    if (!canvas || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        return false;
    }

    try {
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!blob) return false;
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        return true;
    } catch {
        return false;
    }
}

async function copySelectionToClipboard(cut = false) {
    const canvas = getSelectionCanvas();
    if (!canvas || !chalkboardState.selectionRect) return;
    if (cut) invalidateAgentChalkboardDrafts();

    chalkboardState.clipboardImage = canvas;
    await writeCanvasToClipboard(canvas);

    if (cut && chalkboardState.ctx) {
        pushChalkHistory();
        const rect = chalkboardState.selectionRect;
        chalkboardState.ctx.clearRect(rect.left, rect.top, rect.width, rect.height);
        markChalkboardUserContent(true);
        clearSelectionBox();
    }
}

async function pasteClipboardImage() {
    let imageBlob = null;

    if (navigator.clipboard?.read) {
        try {
            const items = await navigator.clipboard.read();
            for (const item of items) {
                const imageType = item.types.find(type => type.startsWith('image/'));
                if (imageType) {
                    imageBlob = await item.getType(imageType);
                    break;
                }
            }
        } catch {
            imageBlob = null;
        }
    }

    if (!imageBlob && chalkboardState.clipboardImage) {
        imageBlob = await new Promise(resolve => chalkboardState.clipboardImage.toBlob(resolve, 'image/png'));
    }

    if (!imageBlob) return;

    const objectUrl = URL.createObjectURL(imageBlob);
    const img = new Image();
    img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        chalkboardState.pendingImage = img;
        chalkboardState.tool = 'image';
        clearSelectionBox();
        syncChalkboardUI();
        updatePlacementGuide({
            x: chalkboardState.cssWidth / 2,
            y: chalkboardState.cssHeight / 2
        });
    };
    img.src = objectUrl;
}

function syncChalkAttachButton() {
    if (!btnChalkAttach) return;
    btnChalkAttach.classList.toggle('active', isChalkboardAttachmentEnabled);
    btnChalkAttach.setAttribute('aria-pressed', isChalkboardAttachmentEnabled ? 'true' : 'false');
    btnChalkAttach.title = isChalkboardAttachmentEnabled ? '本次對話會附上目前 Chalkboard 圖片' : '附上 Chalkboard';
}

function toggleChalkboardAttachment() {
    isChalkboardAttachmentEnabled = !isChalkboardAttachmentEnabled;
    localStorage.setItem('chat_attach_chalkboard', String(isChalkboardAttachmentEnabled));
    syncChalkAttachButton();
}

function isVisionCapableModelName(modelName) {
    return /(vision|vlm|multimodal|nano-vl|paligemma|kosmos|fuyu|neva|vila|deplot|-vl\b|\bqwen[\w.-]*vl\b|gemma[-_ ]?3\b|gpt-4o|gpt-4\.1|gemini|claude[-_ ]?3|claude[-_ ]?4)/i.test(String(modelName || ''));
}

function syncVisionModelInputs(useDropdown, visionModel = '', models = []) {
    if (!settingVisionModelName || !settingVisionModelSelect) return;

    if (useDropdown) {
        settingVisionModelName.style.display = 'none';
        settingVisionModelSelect.style.display = 'block';
        const visionModels = models.filter(model => isVisionCapableModelName(model.name));
        const autoSelectText = currentLocale === 'en-US' ? 'Auto-select Vision Model' : '自動挑選 Vision 模型';
        const options = [`<option value="">${escapeHtml(autoSelectText)}</option>`]
            .concat(visionModels.map(model => `<option value="${escapeHtml(model.name)}" ${model.name === visionModel ? 'selected' : ''}>${escapeHtml(model.name)}</option>`));
        settingVisionModelSelect.innerHTML = options.join('');
        if (visionModel && !visionModels.some(model => model.name === visionModel)) {
            const currentText = currentLocale === 'en-US' ? '(current setting)' : '（目前設定）';
            settingVisionModelSelect.innerHTML += `<option value="${escapeHtml(visionModel)}" selected>${escapeHtml(visionModel)}${escapeHtml(currentText)}</option>`;
        }
        if (visionModelHelpText) {
            visionModelHelpText.textContent = visionModels.length > 0
                ? (currentLocale === 'en-US'
                    ? 'Specify a vision model for processing Chalkboard sketches and image understanding; leave empty to auto-select.'
                    : '這裡可指定處理 Chalkboard 與圖片理解的 vision 模型；留空則自動挑選。')
                : (currentLocale === 'en-US'
                    ? 'No vision models detected in this provider\'s model list; you can leave empty to auto-select or enter manually.'
                    : '此 Provider 的模型清單裡目前沒有明確辨識出的 vision 模型；可留空自動挑選，或手動填入。');
        }
    } else {
        settingVisionModelName.style.display = 'block';
        settingVisionModelSelect.style.display = 'none';
        settingVisionModelName.value = visionModel;
        if (visionModelHelpText) {
            visionModelHelpText.textContent = currentLocale === "en-US" ? "Used for reading Chalkboard sketches and multi-modal content. Leave empty for auto-selection." : "用於讀取 Chalkboard 草圖、上傳圖片與其他多模態內容。留空時，系統會自動挑選同 Provider 的 vision 模型。";
        }
    }
}

function setupChalkboard() {
    if (!chalkboardCanvas || !chalkboardSurface) return;

    chalkboardState.ctx = chalkboardCanvas.getContext('2d');
    resizeChalkboardCanvas();
    syncChalkboardUI();

    chalkModeButtons.forEach(btn => {
        btn.addEventListener('click', async () => {
            if (chalkboardState.pendingText && chalkboardState.pendingTextRect) {
                commitPendingTextPlacement();
            }
            cancelPendingChalkPreview();
            clearSelectionBox();
            const tool = btn.dataset.tool || 'chalk';
            if (tool === 'chalk') {
                chalkboardState.tool = 'chalk';
                chalkboardState.color = btn.dataset.color || '#f5f1e8';
                chalkboardState.pendingImage = null;
                chalkboardState.pendingText = null;
            } else {
                chalkboardState.tool = tool;
                if (tool !== 'image') {
                    chalkboardState.pendingImage = null;
                }
                if (tool !== 'text') {
                    chalkboardState.pendingText = null;
                    chalkboardState.pendingTextRect = null;
                    chalkboardState.pendingTextSnapshot = null;
                    chalkboardState.pendingTextPreviewUrl = null;
                }
                if (tool === 'text' && !(await requestPendingChalkText())) {
                    chalkboardState.tool = 'chalk';
                }
            }
            syncChalkboardUI();
        });
    });

    chalkSizeButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const size = Number(btn.dataset.size || 4);
            chalkboardState.size = size;
            chalkboardState.eraserSize = Math.max(18, size * 3);
            syncChalkboardUI();
        });
    });

    chalkUploadButton?.addEventListener('click', () => chalkImageInput?.click());
    chalkImageInput?.addEventListener('change', handleChalkImageUpload);
    chalkSaveButton?.addEventListener('click', saveChalkboardImage);
    chalkClearButton?.addEventListener('click', clearChalkboard);
    chalkPagePrevButton?.addEventListener('click', () => switchChalkboardPage(chalkboardState.activePageIndex - 1));
    chalkPageNextButton?.addEventListener('click', () => switchChalkboardPage(chalkboardState.activePageIndex + 1));
    chalkPageAddButton?.addEventListener('click', () => createChalkboardPage());
    chalkUndoButton?.addEventListener('click', undoChalkAction);
    chalkRedoButton?.addEventListener('click', redoChalkAction);
    chalkCopyButton?.addEventListener('click', () => copySelectionToClipboard(false));
    chalkCutButton?.addEventListener('click', () => copySelectionToClipboard(true));
    chalkPasteButton?.addEventListener('click', pasteClipboardImage);

    chalkboardCanvas.addEventListener('pointerdown', startChalkStroke);
    chalkboardCanvas.addEventListener('pointermove', drawChalkStroke);
    chalkboardCanvas.addEventListener('pointerup', endChalkStroke);
    chalkboardCanvas.addEventListener('pointerleave', handleChalkPointerLeave);
    chalkboardCanvas.addEventListener('pointercancel', endChalkStroke);
    chalkTextBox?.addEventListener('pointerdown', startTextBoxManipulation);
    chalkTextBox?.addEventListener('pointermove', moveTextBoxManipulation);
    chalkTextBox?.addEventListener('pointerup', endTextBoxManipulation);
    chalkTextBox?.addEventListener('pointercancel', endTextBoxManipulation);

    document.addEventListener('keydown', (event) => {
        if (activeTab !== 'chalkboard' || !chalkboardState.hasInteracted) return;
        if (!(event.ctrlKey || event.metaKey)) return;
        const target = event.target;
        if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable) {
            return;
        }
        const key = event.key.toLowerCase();
        if (key === 'c' && chalkboardState.selectionRect) {
            event.preventDefault();
            copySelectionToClipboard(false);
        } else if (key === 'x' && chalkboardState.selectionRect) {
            event.preventDefault();
            copySelectionToClipboard(true);
        } else if (key === 'v') {
            event.preventDefault();
            pasteClipboardImage();
        }
    });
}

function syncChalkboardUI() {
    const toolsLocked = !chalkboardState.hasInteracted;

    chalkModeButtons.forEach(btn => {
        const tool = btn.dataset.tool;
        const active = tool === 'chalk'
            ? chalkboardState.tool === 'chalk' && btn.dataset.color === chalkboardState.color
            : chalkboardState.tool === tool;
        btn.classList.toggle('active', active);
        btn.disabled = toolsLocked;
    });

    chalkSizeButtons.forEach(btn => {
        btn.classList.toggle('active', Number(btn.dataset.size || 0) === chalkboardState.size);
        btn.disabled = toolsLocked;
    });

    chalkSaveButton && (chalkSaveButton.disabled = toolsLocked);
    chalkClearButton && (chalkClearButton.disabled = !chalkboardState.pages.length);
    chalkPagePrevButton && (chalkPagePrevButton.disabled = chalkboardState.activePageIndex <= 0);
    chalkPageNextButton && (chalkPageNextButton.disabled = chalkboardState.activePageIndex >= chalkboardState.pages.length - 1);
    chalkPageAddButton && (chalkPageAddButton.disabled = false);
    if (chalkPageIndicator) {
        chalkPageIndicator.textContent = currentLocale === 'en-US'
            ? `Page ${chalkboardState.activePageIndex + 1} / ${chalkboardState.pages.length}`
            : `第 ${chalkboardState.activePageIndex + 1} / ${chalkboardState.pages.length} 頁`;
    }
    chalkUndoButton && (chalkUndoButton.disabled = toolsLocked || !chalkboardState.history.length);
    chalkRedoButton && (chalkRedoButton.disabled = toolsLocked || !chalkboardState.future.length);
    chalkCopyButton && (chalkCopyButton.disabled = toolsLocked || !chalkboardState.selectionRect);
    chalkCutButton && (chalkCutButton.disabled = toolsLocked || !chalkboardState.selectionRect);
    chalkPasteButton && (chalkPasteButton.disabled = toolsLocked);
    chalkUploadButton && (chalkUploadButton.disabled = toolsLocked);

    syncSelectionBox();
    updateChalkboardCursor();
}

function resizeChalkboardCanvas() {
    if (!chalkboardCanvas || !chalkboardSurface || !chalkboardState.ctx) return;

    const rect = getChalkInputRect();
    const dpr = window.devicePixelRatio || 1;
    const cssWidth = Math.max(1, Math.round(rect.width));
    const cssHeight = Math.max(1, Math.round(rect.height));
    const nextWidth = Math.max(1, Math.floor(cssWidth * dpr));
    const nextHeight = Math.max(1, Math.floor(cssHeight * dpr));

    if (chalkboardCanvas.width === nextWidth && chalkboardCanvas.height === nextHeight) return;

    const snapshot = document.createElement('canvas');
    snapshot.width = chalkboardCanvas.width;
    snapshot.height = chalkboardCanvas.height;
    const snapshotCtx = snapshot.getContext('2d');
    if (chalkboardCanvas.width && chalkboardCanvas.height) {
        snapshotCtx.drawImage(chalkboardCanvas, 0, 0);
    }

    // 記住舊的 CSS 尺寸，用於 pendingTextRect 比例映射
    const prevCssWidth = chalkboardState.cssWidth || cssWidth;
    const prevCssHeight = chalkboardState.cssHeight || cssHeight;

    chalkboardCanvas.width = nextWidth;
    chalkboardCanvas.height = nextHeight;
    chalkboardState.cssWidth = cssWidth;
    chalkboardState.cssHeight = cssHeight;
    chalkboardState.ctx.setTransform(1, 0, 0, 1, 0, 0);
    chalkboardState.ctx.scale(dpr, dpr);
    chalkboardState.ctx.lineCap = 'round';
    chalkboardState.ctx.lineJoin = 'round';

    if (!chalkboardState.hasInteracted) {
        drawChalkboardWelcome();
    } else if (snapshot.width && snapshot.height) {
        chalkboardState.ctx.save();
        chalkboardState.ctx.imageSmoothingEnabled = false;
        chalkboardState.ctx.drawImage(snapshot, 0, 0, cssWidth, cssHeight);
        chalkboardState.ctx.restore();
        if (prevCssWidth > 0 && prevCssHeight > 0) {
            const scaleX = cssWidth / prevCssWidth;
            const scaleY = cssHeight / prevCssHeight;
            const scaleRect = (rectValue) => {
                if (!rectValue) return rectValue;
                return {
                    left: rectValue.left * scaleX,
                    top: rectValue.top * scaleY,
                    width: rectValue.width * scaleX,
                    height: rectValue.height * scaleY,
                };
            };
            const scalePoint = (pointValue) => {
                if (!pointValue) return pointValue;
                return {
                    x: pointValue.x * scaleX,
                    y: pointValue.y * scaleY,
                };
            };
            const scaleTextManipulation = (manipulationValue) => {
                if (!manipulationValue) return manipulationValue;
                return {
                    ...manipulationValue,
                    originPoint: scalePoint(manipulationValue.originPoint),
                    originRect: scaleRect(manipulationValue.originRect),
                    anchorLeft: typeof manipulationValue.anchorLeft === 'number' ? (manipulationValue.anchorLeft * scaleX) : manipulationValue.anchorLeft,
                    anchorTop: typeof manipulationValue.anchorTop === 'number' ? (manipulationValue.anchorTop * scaleY) : manipulationValue.anchorTop,
                    anchorRight: typeof manipulationValue.anchorRight === 'number' ? (manipulationValue.anchorRight * scaleX) : manipulationValue.anchorRight,
                    anchorBottom: typeof manipulationValue.anchorBottom === 'number' ? (manipulationValue.anchorBottom * scaleY) : manipulationValue.anchorBottom,
                };
            };
            chalkboardState.pendingTextRect = scaleRect(chalkboardState.pendingTextRect);
            chalkboardState.selectionRect = scaleRect(chalkboardState.selectionRect);
            chalkboardState.dragStart = scalePoint(chalkboardState.dragStart);
            chalkboardState.hoverPoint = scalePoint(chalkboardState.hoverPoint);
            chalkboardState.dragPresetEnd = scalePoint(chalkboardState.dragPresetEnd);
            chalkboardState.textManipulation = scaleTextManipulation(chalkboardState.textManipulation);
        }
        if (chalkboardState.pendingText && chalkboardState.pendingTextRect) {
            refreshPendingTextPreview();
            chalkboardState.pendingTextSnapshot = createCanvasSnapshot();
            syncPendingTextBox();
            syncSelectionBox();
            return;
        }
        syncSelectionBox();
        if (chalkboardState.dragStart && chalkboardState.hoverPoint && (
            chalkboardState.pendingShapePreview ||
            ((chalkboardState.tool === 'image' || chalkboardState.tool === 'text') && chalkboardState.drawing)
        )) {
            previewChalkObject(chalkboardState.hoverPoint);
        }
    }
}

function getChalkInputRect() {
    // 直接使用 canvas 的 bounding rect，因為 canvas 已經是 inset: 0 填滿 surface 的內容區域
    return chalkboardCanvas.getBoundingClientRect();
}

function getChalkPoint(event) {
    const rect = getChalkInputRect();
    const normalizedX = rect.width > 0 ? ((event.clientX - rect.left) / rect.width) : 0;
    const normalizedY = rect.height > 0 ? ((event.clientY - rect.top) / rect.height) : 0;
    const clampedX = Math.max(0, Math.min(1, normalizedX));
    const clampedY = Math.max(0, Math.min(1, normalizedY));
    return {
        x: clampedX * chalkboardState.cssWidth,
        y: clampedY * chalkboardState.cssHeight
    };
}

function startChalkStroke(event) {
    invalidateAgentChalkboardDrafts();
    const activated = activateChalkboard();
    if (activated) return;

    const point = getChalkPoint(event);
    const tool = chalkboardState.tool;
    if (tool === 'none') {
        updatePlacementGuide(point);
        return;
    }

    if (tool !== 'text' && chalkboardState.pendingText && chalkboardState.pendingTextRect) {
        commitPendingTextPlacement();
    }

    if (tool !== 'select' && chalkboardState.selectionRect) {
        clearSelectionBox();
        syncChalkboardUI();
    }

    if (tool === 'select') {
        chalkboardState.drawing = true;
        chalkboardState.dragStart = point;
        chalkboardState.hoverPoint = point;
        chalkboardState.selectionRect = getNormalizedRect(point, point);
        syncSelectionBox();
        chalkboardCanvas.setPointerCapture?.(event.pointerId);
        return;
    }

    if (tool === 'chalk' || tool === 'eraser') {
        pushChalkHistory();
        chalkboardState.drawing = true;
        chalkboardState.lastPoint = point;
        chalkboardCanvas.setPointerCapture?.(event.pointerId);
        if (tool === 'chalk') {
            drawChalkDot(point);
        } else {
            drawChalkStroke(event);
        }
        return;
    }

    if (tool === 'image') {
        if (tool === 'image' && !chalkboardState.pendingImage) return;
        const rect = tool === 'image' ? getImagePlacementRect(point) : getTextPlacementRect(point);
        if (!rect) return;
        chalkboardState.drawing = true;
        chalkboardState.lastPoint = point;
        chalkboardState.dragStart = {
            x: rect.left,
            y: rect.top
        };
        chalkboardState.dragPresetEnd = {
            x: rect.left + rect.width,
            y: rect.top + rect.height
        };
        chalkboardState.dragSnapshot = createCanvasSnapshot();
        chalkboardState.hoverPoint = chalkboardState.dragPresetEnd;
        hidePlacementGuide();
        chalkboardCanvas.setPointerCapture?.(event.pointerId);
        return;
    }

    if (tool === 'text') {
        if (!chalkboardState.pendingText) return;

        if (!chalkboardState.pendingTextRect) {
            placePendingTextAt(point);
            return;
        }

        commitPendingTextPlacement();
        return;
    }

    if (!chalkboardState.dragStart) {
        chalkboardState.dragStart = point;
        chalkboardState.dragSnapshot = createCanvasSnapshot();
        chalkboardState.hoverPoint = point;
        chalkboardState.pendingShapePreview = true;
        return;
    }

    commitChalkObject(point);
    chalkboardState.dragStart = null;
    chalkboardState.dragSnapshot = null;
    chalkboardState.hoverPoint = null;
    chalkboardState.pendingShapePreview = false;
}

function drawChalkDot(point) {
    const ctx = chalkboardState.ctx;
    if (!ctx) return;
    ctx.save();
    ctx.fillStyle = chalkboardState.color;
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(1.8, chalkboardState.size * 0.45), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

function drawChalkStroke(event) {
    const point = getChalkPoint(event);
    chalkboardState.hoverPoint = point;
    const tool = chalkboardState.tool;
    if (tool === 'text') {
        updateChalkboardCursor();
    }

    if (tool === 'select') {
        if (!chalkboardState.drawing || !chalkboardState.dragStart) return;
        chalkboardState.selectionRect = getNormalizedRect(chalkboardState.dragStart, point);
        syncSelectionBox();
        return;
    }

    if ((tool === 'line' || tool === 'rect' || tool === 'circle') && chalkboardState.dragStart) {
        previewChalkObject(point);
        return;
    }

    if (tool === 'image') {
        if (chalkboardState.drawing && chalkboardState.dragStart) {
            previewChalkObject(point);
        } else {
            updatePlacementGuide(point);
        }
        return;
    }

    if (tool === 'text') {
        if (!chalkboardState.pendingTextRect) {
            updatePlacementGuide(point);
        }
        return;
    }

    if (!chalkboardState.drawing || !chalkboardState.lastPoint) return;

    const ctx = chalkboardState.ctx;
    const isEraser = tool === 'eraser';

    ctx.save();
    ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
    ctx.strokeStyle = isEraser ? 'rgba(0,0,0,1)' : chalkboardState.color;
    ctx.lineWidth = isEraser ? chalkboardState.eraserSize : chalkboardState.size;
    ctx.globalAlpha = isEraser ? 1 : 0.88;
    ctx.beginPath();
    ctx.moveTo(chalkboardState.lastPoint.x, chalkboardState.lastPoint.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();

    if (!isEraser) {
        ctx.lineWidth = Math.max(1, chalkboardState.size * 0.24);
        ctx.globalAlpha = 0.22;
        ctx.beginPath();
        ctx.moveTo(chalkboardState.lastPoint.x + 1.2, chalkboardState.lastPoint.y - 0.8);
        ctx.lineTo(point.x + 1.2, point.y - 0.8);
        ctx.stroke();
    }
    ctx.restore();

    chalkboardState.lastPoint = point;
    if (!isEraser) {
        spawnChalkDust(point);
    }
}

function spawnChalkDust(point) {
    const ctx = chalkboardState.ctx;
    if (!ctx) return;
    ctx.save();
    ctx.fillStyle = chalkboardState.color;
    ctx.globalAlpha = 0.14;
    for (let i = 0; i < 2; i += 1) {
        const offsetX = (Math.random() - 0.5) * 10;
        const offsetY = (Math.random() - 0.5) * 10;
        ctx.beginPath();
        ctx.arc(point.x + offsetX, point.y + offsetY, Math.random() * 1.2 + 0.4, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

function endChalkStroke(event) {
    if (!chalkboardState.drawing) return;
    const eventPoint = event ? getChalkPoint(event) : chalkboardState.lastPoint;
    const point = chalkboardState.hoverPoint || chalkboardState.dragPresetEnd || eventPoint;
    const completedTool = chalkboardState.tool;
    if (completedTool === 'select' && chalkboardState.dragStart) {
        chalkboardState.selectionRect = getNormalizedRect(chalkboardState.dragStart, point);
        syncChalkboardUI();
    }
    if (chalkboardState.tool === 'image' && chalkboardState.dragStart) {
        commitChalkObject(point);
    }
    chalkboardState.drawing = false;
    chalkboardState.lastPoint = null;
    if (chalkboardState.tool === 'image') {
        chalkboardState.dragStart = null;
        chalkboardState.dragSnapshot = null;
        chalkboardState.hoverPoint = null;
        chalkboardState.dragPresetEnd = null;
    }
    if (chalkboardState.tool === 'select') {
        chalkboardState.dragStart = null;
        chalkboardState.hoverPoint = null;
    }
    if (chalkboardState.tool === 'text') {
        chalkboardState.textManipulation = null;
        syncPendingTextBox();
    }
    hidePlacementGuide();
    if (event?.pointerId !== undefined) {
        chalkboardCanvas.releasePointerCapture?.(event.pointerId);
    }
    if (completedTool === 'chalk' || completedTool === 'eraser') {
        markChalkboardUserContent(true);
    }
}

function handleChalkPointerLeave(event) {
    if (chalkboardState.drawing) {
        endChalkStroke(event);
        return;
    }
    hidePlacementGuide();
}

function startTextBoxManipulation(event) {
    if (chalkboardState.tool !== 'text' || !chalkboardState.pendingTextRect) return;
    invalidateAgentChalkboardDrafts();

    const handle = event.target instanceof HTMLElement && event.target.dataset.handle
        ? event.target.dataset.handle
        : 'move';
    const point = getChalkPoint(event);

    chalkboardState.textManipulation = {
        mode: handle === 'move' ? 'move' : 'resize',
        handle: handle === 'move' ? null : handle,
        originPoint: point,
        originRect: { ...chalkboardState.pendingTextRect },
        anchorLeft: chalkboardState.pendingTextRect.left,
        anchorTop: chalkboardState.pendingTextRect.top,
        anchorRight: chalkboardState.pendingTextRect.left + chalkboardState.pendingTextRect.width,
        anchorBottom: chalkboardState.pendingTextRect.top + chalkboardState.pendingTextRect.height
    };
    chalkboardState.drawing = true;
    chalkboardState.hoverPoint = point;
    chalkTextBox?.setPointerCapture?.(event.pointerId);
    event.preventDefault();
    event.stopPropagation();
}

function moveTextBoxManipulation(event) {
    if (chalkboardState.tool !== 'text' || !chalkboardState.drawing || !chalkboardState.textManipulation) return;
    const point = getChalkPoint(event);
    chalkboardState.hoverPoint = point;
    updatePendingTextRect(point);
    event.preventDefault();
    event.stopPropagation();
}

function endTextBoxManipulation(event) {
    if (chalkboardState.tool !== 'text' || !chalkboardState.drawing || !chalkboardState.textManipulation) return;
    chalkboardState.drawing = false;
    chalkboardState.textManipulation = null;
    syncPendingTextBox();
    if (event?.pointerId !== undefined) {
        chalkTextBox?.releasePointerCapture?.(event.pointerId);
    }
    event.preventDefault();
    event.stopPropagation();
}

function openTextToolModal() {
    if (!textToolOverlay) {
        return Promise.resolve(false);
    }

    textToolContent.value = chalkboardState.textToolSettings.content || '';
    textToolFontFamily.value = chalkboardState.textToolSettings.fontFamily || '"DFKai-SB", "BiauKai", serif';
    textToolFontStyle.value = chalkboardState.textToolSettings.fontStyle || 'chalk';
    textToolFontSize.value = String(chalkboardState.textToolSettings.fontSize || 28);
    if (textToolColor) {
        textToolColor.value = chalkboardState.textToolSettings.color || '#f5f1e8';
    }
    if (textToolAlign) {
        textToolAlign.value = chalkboardState.textToolSettings.align || 'left';
    }
    if (textToolBold) {
        textToolBold.checked = chalkboardState.textToolSettings.bold !== false;
    }
    if (textToolItalic) {
        textToolItalic.checked = Boolean(chalkboardState.textToolSettings.italic);
    }
    textToolOverlay.classList.add('visible');
    requestAnimationFrame(() => textToolContent?.focus());

    return new Promise(resolve => {
        chalkboardState.textToolResolver = resolve;
    });
}

function closeTextToolModal(confirmed) {
    if (!textToolOverlay) return;
    textToolOverlay.classList.remove('visible');

    const resolver = chalkboardState.textToolResolver;
    chalkboardState.textToolResolver = null;
    if (resolver) {
        resolver(Boolean(confirmed));
    }
}

function getTextStyleFallback(fontStyle) {
    const styleMap = {
        chalk: '"Comic Sans MS", "Bradley Hand", "Segoe Print", cursive',
        board: '"Segoe Print", "Comic Sans MS", cursive',
        clean: '"Segoe UI", "Trebuchet MS", sans-serif',
        serif: 'Georgia, "Times New Roman", serif',
        mono: '"Courier New", monospace'
    };
    return styleMap[fontStyle] || styleMap.chalk;
}

function buildTextFontFamily(baseFamily, fontStyle) {
    const fallback = getTextStyleFallback(fontStyle);
    return `${baseFamily}, ${fallback}`;
}

function resetPendingChalkState() {
    cancelPendingChalkPreview(false);
    hidePlacementGuide();
    hidePendingTextBox();
    clearSelectionBox();
    chalkboardState.pendingText = null;
    chalkboardState.pendingTextRect = null;
    chalkboardState.pendingTextSnapshot = null;
    chalkboardState.pendingTextPreviewUrl = null;
    chalkboardState.textManipulation = null;
}

let agentChalkboardDraftGeneration = 0;

function invalidateAgentChalkboardDrafts() {
    agentChalkboardDraftGeneration += 1;
}

function undoChalkAction() {
    resetPendingChalkState();

    const snapshot = chalkboardState.history.pop();
    if (!snapshot) return;
    invalidateAgentChalkboardDrafts();
    pushChalkFuture();

    clearChalkboardSurface();
    chalkboardState.ctx.drawImage(snapshot, 0, 0, chalkboardState.cssWidth, chalkboardState.cssHeight);
    chalkboardState.hasInteracted = true;
    markChalkboardUserContent(chalkboardState.history.length > 0);
}

function redoChalkAction() {
    resetPendingChalkState();

    const snapshot = chalkboardState.future.pop();
    if (!snapshot) return;
    invalidateAgentChalkboardDrafts();

    const currentSnapshot = createCanvasSnapshot();
    if (currentSnapshot) {
        chalkboardState.history.push(currentSnapshot);
        if (chalkboardState.history.length > 30) {
            chalkboardState.history.shift();
        }
    }

    clearChalkboardSurface();
    chalkboardState.ctx.drawImage(snapshot, 0, 0, chalkboardState.cssWidth, chalkboardState.cssHeight);
    chalkboardState.hasInteracted = true;
    markChalkboardUserContent(true);
}

function persistActiveChalkboardPage() {
    const page = chalkboardState.pages[chalkboardState.activePageIndex];
    if (!page || !chalkboardState.ctx || !chalkboardCanvas) return;
    page.snapshot = createCanvasSnapshot();
    page.history = chalkboardState.history.slice();
    page.future = chalkboardState.future.slice();
    page.hasInteracted = chalkboardState.hasInteracted;
    page.hasUserContent = chalkboardState.hasUserContent;
}

function restoreChalkboardPage(page) {
    if (!page || !chalkboardState.ctx) return;
    cancelPendingChalkPreview(false);
    hidePendingTextBox();
    clearSelectionBox();
    chalkboardState.history = Array.isArray(page.history) ? page.history.slice() : [];
    chalkboardState.future = Array.isArray(page.future) ? page.future.slice() : [];
    chalkboardState.hasInteracted = Boolean(page.hasInteracted);
    chalkboardState.hasUserContent = Boolean(page.hasUserContent);
    clearChalkboardSurface();
    if (page.snapshot) {
        chalkboardState.ctx.drawImage(page.snapshot, 0, 0, chalkboardState.cssWidth, chalkboardState.cssHeight);
    } else if (!chalkboardState.hasInteracted) {
        drawChalkboardWelcome();
    }
    syncChalkboardUI();
}

function switchChalkboardPage(index) {
    if (index < 0 || index >= chalkboardState.pages.length || index === chalkboardState.activePageIndex) return;
    invalidateAgentChalkboardDrafts();
    persistActiveChalkboardPage();
    chalkboardState.activePageIndex = index;
    restoreChalkboardPage(chalkboardState.pages[index]);
}

function createChalkboardPage(options = {}) {
    if (!options.preserveAgentDraft) invalidateAgentChalkboardDrafts();
    if (!chalkboardState.ctx) return;
    persistActiveChalkboardPage();
    chalkboardState.pages.push({ snapshot: null, hasInteracted: true, hasUserContent: false, history: [], future: [] });
    chalkboardState.activePageIndex = chalkboardState.pages.length - 1;
    restoreChalkboardPage(chalkboardState.pages[chalkboardState.activePageIndex]);
    showChalkboardFloatHint(currentLocale === 'en-US' ? 'New Chalkboard page created.' : '已新增黑板頁。');
}

function clearChalkboard() {
    invalidateAgentChalkboardDrafts();
    if (!chalkboardState.pages.length) return;
    const removedPage = chalkboardState.activePageIndex;
    if (chalkboardState.pages.length === 1) {
        chalkboardState.pages[0] = { snapshot: null, hasInteracted: true, hasUserContent: false, history: [], future: [] };
        chalkboardState.activePageIndex = 0;
    } else {
        chalkboardState.pages.splice(removedPage, 1);
        chalkboardState.activePageIndex = Math.min(removedPage, chalkboardState.pages.length - 1);
    }
    restoreChalkboardPage(chalkboardState.pages[chalkboardState.activePageIndex]);
    addUILog(currentLocale === 'en-US' ? 'Current Chalkboard page deleted.' : '已刪除目前黑板頁。', 'success');
}

function saveChalkboardImage() {
    if (!chalkboardCanvas) return;

    const base64Image = chalkboardCanvas.toDataURL('image/png');
    api('/api/chalkboard/export-file', { method: 'POST', body: { imageBase64: base64Image } }).then((data) => {
        if (data.success) {
            addUILog('✅ ' + t('chalkboard.exportSuccess', { fileName: data.fileName || data.filePath }), 'success');
        } else if (data.cancelled) {
            addUILog('ℹ️ ' + t('chalkboard.exportCancelled'), 'info');
        } else {
            // fallback: 若原生另存失敗，仍嘗試瀏覽器下載
            const link = document.createElement('a');
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            link.href = base64Image;
            link.download = `chalkboard-${timestamp}.png`;
            link.click();
            addUILog('⚠️ ' + t('chalkboard.exportFallback', { error: data.error || 'Unknown error' }), 'warn');
        }
    });
}

function handleChalkImageUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
        const img = new Image();
        img.onload = () => {
            cancelPendingChalkPreview();
            chalkboardState.pendingImage = img;
            chalkboardState.tool = 'image';
            syncChalkboardUI();
            updatePlacementGuide(chalkboardState.hoverPoint || {
                x: chalkboardState.cssWidth / 2,
                y: chalkboardState.cssHeight / 2
            });
        };
        img.onerror = () => {
            addUILog(`❌ ${t('chalkboard.imageLoadFailed')}`, 'error');
        };
        img.src = String(reader.result);
    };
    reader.onerror = () => {
        addUILog(`❌ ${t('chalkboard.imageReadFailed', { error: reader.error?.message || 'Unknown error' })}`, 'error');
    };
    reader.readAsDataURL(file);
    event.target.value = '';
}

function activateChalkboard() {
    if (chalkboardState.hasInteracted) return false;
    chalkboardState.hasInteracted = true;
    chalkboardState.history = [];
    chalkboardState.tool = 'none';
    clearChalkboardSurface();
    drawChalkboardHint();
    syncChalkboardUI();
    return true;
}

function clearChalkboardSurface() {
    if (!chalkboardState.ctx) return;
    chalkboardState.ctx.clearRect(0, 0, chalkboardState.cssWidth, chalkboardState.cssHeight);
}

function pushChalkHistory(snapshot = null, options = {}) {
    const source = snapshot || createCanvasSnapshot();
    if (!source) return;

    const record = document.createElement('canvas');
    record.width = source.width;
    record.height = source.height;
    const recordCtx = record.getContext('2d');
    recordCtx.drawImage(source, 0, 0);
    chalkboardState.history.push(record);
    if (!options.preserveFuture) {
        chalkboardState.future = [];
    }

    if (chalkboardState.history.length > 30) {
        chalkboardState.history.shift();
    }
}

function pushChalkFuture(snapshot = null) {
    const source = snapshot || createCanvasSnapshot();
    if (!source) return;

    const record = document.createElement('canvas');
    record.width = source.width;
    record.height = source.height;
    const recordCtx = record.getContext('2d');
    recordCtx.drawImage(source, 0, 0);
    chalkboardState.future.push(record);

    if (chalkboardState.future.length > 30) {
        chalkboardState.future.shift();
    }
}

function cancelPendingChalkPreview(restorePreview = true) {
    if (restorePreview && chalkboardState.dragSnapshot && (chalkboardState.pendingShapePreview || chalkboardState.drawing)) {
        restoreCanvasSnapshot(chalkboardState.dragSnapshot);
    }
    chalkboardState.drawing = false;
    chalkboardState.lastPoint = null;
    chalkboardState.dragStart = null;
    chalkboardState.dragSnapshot = null;
    chalkboardState.hoverPoint = null;
    chalkboardState.dragPresetEnd = null;
    chalkboardState.pendingShapePreview = false;
    chalkboardState.textManipulation = null;
    if (!chalkboardState.pendingTextRect) {
        chalkboardState.pendingTextSnapshot = null;
        chalkboardState.pendingTextPreviewUrl = null;
    }
    hidePlacementGuide();
}

function createCanvasSnapshot() {
    const snapshot = document.createElement('canvas');
    snapshot.width = chalkboardCanvas.width;
    snapshot.height = chalkboardCanvas.height;
    const snapshotCtx = snapshot.getContext('2d');
    snapshotCtx.drawImage(chalkboardCanvas, 0, 0);
    return snapshot;
}

function restoreCanvasSnapshot(snapshot) {
    if (!snapshot || !chalkboardState.ctx) return;
    clearChalkboardSurface();
    chalkboardState.ctx.drawImage(snapshot, 0, 0, chalkboardState.cssWidth, chalkboardState.cssHeight);
}

function previewChalkObject(point) {
    if (!chalkboardState.dragStart) return;
    restoreCanvasSnapshot(chalkboardState.dragSnapshot);
    drawChalkObject(chalkboardState.dragStart, point, true);
}

function commitChalkObject(point) {
    if (!chalkboardState.dragStart) return;
    pushChalkHistory(chalkboardState.dragSnapshot);
    restoreCanvasSnapshot(chalkboardState.dragSnapshot);
    drawChalkObject(chalkboardState.dragStart, point, false);
    markChalkboardUserContent(true);
}

function drawChalkObject(start, end, preview) {
    if (!start || !end || !chalkboardState.ctx) return;

    const ctx = chalkboardState.ctx;
    const left = Math.min(start.x, end.x);
    const top = Math.min(start.y, end.y);
    const width = Math.abs(end.x - start.x);
    const height = Math.abs(end.y - start.y);

    ctx.save();
    ctx.strokeStyle = chalkboardState.color;
    ctx.fillStyle = chalkboardState.color;
    ctx.lineWidth = chalkboardState.size;
    ctx.globalAlpha = preview ? 0.6 : 0.9;

    if (chalkboardState.tool === 'line') {
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
    } else if (chalkboardState.tool === 'rect') {
        ctx.strokeRect(left, top, width, height);
    } else if (chalkboardState.tool === 'circle') {
        ctx.beginPath();
        ctx.ellipse(left + width / 2, top + height / 2, Math.max(width / 2, 1), Math.max(height / 2, 1), 0, 0, Math.PI * 2);
        ctx.stroke();
    } else if (chalkboardState.tool === 'image' && chalkboardState.pendingImage) {
        drawPlacedImage(left, top, width, height, preview);
        if (!preview) {
            chalkboardState.pendingImage = null;
            chalkboardState.tool = 'chalk';
            syncChalkboardUI();
        }
    }

    ctx.restore();
}

function drawPlacedImage(left, top, width, height, preview) {
    const img = chalkboardState.pendingImage;
    if (!img || !chalkboardState.ctx) return;

    const ctx = chalkboardState.ctx;
    const targetWidth = Math.max(width, 24);
    const targetHeight = Math.max(height, 24);
    ctx.globalAlpha = preview ? 0.65 : 0.96;
    ctx.drawImage(img, left, top, targetWidth, targetHeight);
    if (preview) {
        ctx.strokeStyle = 'rgba(244, 239, 226, 0.9)';
        ctx.lineWidth = 1;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(left, top, targetWidth, targetHeight);
        ctx.setLineDash([]);
    }
}

function drawPlacedText(left, top, width, height, preview) {
    const block = chalkboardState.pendingText;
    if (!block || !chalkboardState.ctx) return;

    const targetWidth = Math.max(1, width);
    const targetHeight = Math.max(1, height);
    const image = block.previewCanvas;
    if (!image) return;

    const ctx = chalkboardState.ctx;
    ctx.save();
    ctx.globalAlpha = preview ? 0.7 : 0.96;
    ctx.drawImage(image, left, top, targetWidth, targetHeight);
    ctx.restore();
}

function drawChalkboardWelcome() {
    const ctx = chalkboardState.ctx;
    if (!ctx) return;

    chalkboardState.history = [];
    markChalkboardUserContent(false);
    clearChalkboardSurface();

    const padX = 34;
    const titleY = 62;
    const bodyY = 122;
    const warnY = 206;
    const lineWidth = Math.max(320, chalkboardState.cssWidth - padX * 2);

    drawChalkText(t('chalkboardWelcome.title'), padX, titleY, {
        font: '700 28px "Comic Sans MS", "Bradley Hand", "Segoe Print", cursive',
        color: '#f4efe2',
        alpha: 0.96
    });

    drawWrappedChalkText(
        t('chalkboardWelcome.body'),
        padX,
        bodyY,
        lineWidth,
        28,
        {
            font: '400 22px "Comic Sans MS", "Bradley Hand", "Segoe Print", cursive',
            color: '#eef0df',
            alpha: 0.9
        }
    );

    drawWrappedChalkText(
        t('chalkboardWelcome.warn'),
        padX,
        warnY,
        lineWidth,
        28,
        {
            font: '700 22px "Comic Sans MS", "Bradley Hand", "Segoe Print", cursive',
            color: '#f4dd63',
            alpha: 0.92
        }
    );
}

function drawChalkboardHint() {
    if (chalkboardState.hintDrawn) return;
    chalkboardState.hintDrawn = true;
    showChalkboardFloatHint(`${t('chalkboardWelcome.hintTitle')} · ${t('chalkboardWelcome.hintBody')}`);
}

function showChalkboardFloatHint(message) {
    if (!chalkboardFloatHint) return;
    const text = String(message || '').trim();
    if (!text) return;
    chalkboardFloatHint.textContent = text;
    chalkboardFloatHint.classList.add('visible');

    if (chalkboardHintTimer) {
        clearTimeout(chalkboardHintTimer);
        chalkboardHintTimer = null;
    }
    if (chalkboardHintClickDismissHandler) {
        window.removeEventListener('pointerdown', chalkboardHintClickDismissHandler, true);
        chalkboardHintClickDismissHandler = null;
    }

    const hide = () => {
        chalkboardFloatHint.classList.remove('visible');
    };

    chalkboardHintTimer = setTimeout(() => {
        hide();
        chalkboardHintTimer = null;
    }, 3000);

    const onceDismiss = () => {
        if (chalkboardHintTimer) {
            clearTimeout(chalkboardHintTimer);
            chalkboardHintTimer = null;
        }
        hide();
        if (chalkboardHintClickDismissHandler) {
            window.removeEventListener('pointerdown', chalkboardHintClickDismissHandler, true);
            chalkboardHintClickDismissHandler = null;
        }
    };
    chalkboardHintClickDismissHandler = onceDismiss;
    window.addEventListener('pointerdown', chalkboardHintClickDismissHandler, true);
}

function normalizeCollaborativeChalkboardDraft(draft = {}, options = {}) {
    const session = getActiveRemoteSession();
    const inRemoteSession = Boolean(session && session.status === 'active');
    const actorScope = options.actorScope || draft.actorScope || (activeChatMode === 'remote' ? 'remote' : 'local');
    const normalized = { ...draft };
    if (inRemoteSession) {
        normalized.clear = false;
        normalized.replaceLane = draft.replaceLane !== false;
        if (!normalized.position || normalized.position === 'full') {
            normalized.position = actorScope === 'remote' ? 'right' : 'left';
        }
    } else {
        normalized.position = 'full';
    }
    return normalized;
}

function clearChalkboardLane(position = 'full') {
    if (!chalkboardState.ctx) return;
    const pos = String(position || 'full').toLowerCase();
    if (pos === 'left') {
        chalkboardState.ctx.clearRect(0, 0, chalkboardState.cssWidth / 2, chalkboardState.cssHeight);
        return;
    }
    if (pos === 'right') {
        chalkboardState.ctx.clearRect(chalkboardState.cssWidth / 2, 0, chalkboardState.cssWidth / 2, chalkboardState.cssHeight);
        return;
    }
    clearChalkboardSurface();
}

function isMarkdownTableSeparator(line = '') {
    const compact = String(line || '').trim();
    return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(compact);
}

function splitMarkdownTableRow(line = '') {
    const raw = String(line || '').trim();
    if (!raw.includes('|') || isMarkdownTableSeparator(raw)) return null;
    const cells = raw
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => cell.trim().replace(/\s+/g, ' '))
        .filter(Boolean);
    return cells.length >= 2 ? cells : null;
}

function markdownTableToChalkLines(lines = []) {
    const output = [];
    let index = 0;
    while (index < lines.length) {
        const header = splitMarkdownTableRow(lines[index]);
        const separator = index + 1 < lines.length && isMarkdownTableSeparator(lines[index + 1]);
        if (!header || !separator) {
            if (!isMarkdownTableSeparator(lines[index])) output.push(lines[index]);
            index += 1;
            continue;
        }
        index += 2;
        while (index < lines.length) {
            const row = splitMarkdownTableRow(lines[index]);
            if (!row) break;
            const pairs = row.map((cell, cellIndex) => {
                const label = header[cellIndex] || `#${cellIndex + 1}`;
                return `${label}: ${cell}`;
            });
            output.push(pairs.join(' / '));
            index += 1;
        }
    }
    return output;
}

function buildGameReleaseTableDraft(sourceLines = []) {
    for (let index = 0; index + 2 < sourceLines.length; index += 1) {
        const header = splitMarkdownTableRow(sourceLines[index]);
        if (!header || !isMarkdownTableSeparator(sourceLines[index + 1])) continue;
        const nameIndex = header.findIndex((cell) => /(遊戲名稱|game\s*name|title|名稱)/i.test(cell));
        if (nameIndex < 0) continue;
        const dateIndex = header.findIndex((cell) => /(發售日|日期|date|release)/i.test(cell));
        const typeIndex = header.findIndex((cell) => /(類型|type|genre)/i.test(cell));
        const rows = [];
        for (let rowIndex = index + 2; rowIndex < sourceLines.length; rowIndex += 1) {
            const row = splitMarkdownTableRow(sourceLines[rowIndex]);
            if (!row) break;
            const name = normalizeChalkboardTextForCanvas(row[nameIndex] || '');
            if (!name) continue;
            const date = normalizeChalkboardTextForCanvas(row[dateIndex] || '');
            const type = normalizeChalkboardTextForCanvas(row[typeIndex] || '');
            rows.push([date, name, type].filter(Boolean).join('｜').slice(0, 90));
        }
        if (rows.length >= 2) {
            return {
                title: currentLocale === 'en-US' ? 'PC releases at a glance' : 'PC 新作速覽',
                bullets: [...rows.slice(0, 7), currentLocale === 'en-US' ? `${rows.length} releases found; sorted by date.` : `共 ${rows.length} 款，依發售日整理。`],
                layout: 'list',
                position: 'full',
                clear: true,
            };
        }
    }
    return null;
}

function isGameListDraftIntent(userText = '', replyText = '') {
    const combined = `${userText || ''}\n${replyText || ''}`;
    const hasGame = /(遊戲|game|steam|ps5|switch|xbox|nintendo|playstation|ns2?)/i.test(combined);
    const hasList = /(新遊戲|新作|上市|發售|本月|這個月|值得關注|推薦|release|new games?|upcoming)/i.test(combined);
    const hasDateTitle = /\d{1,2}\/\d{1,2}\s*《[^》]+》/.test(replyText || '')
        || /《[^》]+》\s*[:：]/.test(replyText || '');
    return hasGame && (hasList || hasDateTitle);
}

function isGameEntryTitleLine(line = '') {
    const text = String(line || '').trim();
    if (!text || text.length > 120) return false;
    if (/^(以下是|重點|資料來源|趨勢總結|來源|source|trend)/i.test(text)) return false;
    // 7/2《節奏天國：奇蹟之星》（NS/NS2）
    if (/^\d{1,2}\/\d{1,2}\s*《[^》]+》/.test(text)) return true;
    // 《卡爾朵聖譜》：卡牌策略...
    if (/^《[^》]+》\s*[:：]/.test(text)) return true;
    // 1. 《節奏天國》 or 1. 節奏天國（PC）
    if (/^(?:\d+[.)、]|[-*•])\s*《[^》]+》/.test(text)) return true;
    if (/^(?:\d+[.)、])\s*.{2,40}(?:（|\()/.test(text) && /(PC|PS5|Xbox|Switch|NS|Steam)/i.test(text)) return true;
    return false;
}

function isGameListStopLine(line = '') {
    return /^(趨勢總結|資料來源|來源|source|trend|one.?line summary)/i.test(String(line || '').trim());
}

function buildGameDiscoveryListDraft(userText = '', replyText = '') {
    if (!isGameListDraftIntent(userText, replyText)) return null;
    const sourceLines = String(replyText || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    const bullets = [];
    for (let i = 0; i < sourceLines.length; i += 1) {
        const line = sourceLines[i];
        if (!isGameEntryTitleLine(line)) continue;

        let titlePart = normalizeChalkboardTextForCanvas(line)
            .replace(/^(?:[-*•]\s*)?\d+[.)、]\s*/, '')
            .trim();
        // Collect one short blurb from following non-title lines
        const descParts = [];
        let j = i + 1;
        while (j < sourceLines.length) {
            const next = sourceLines[j];
            if (isGameEntryTitleLine(next) || isGameListStopLine(next)) break;
            if (/^(重點|以下是|###|##)/i.test(next)) {
                j += 1;
                continue;
            }
            const cleaned = normalizeChalkboardTextForCanvas(next);
            if (cleaned) descParts.push(cleaned);
            // one short sentence is enough for chalkboard density
            if (descParts.join('').length >= 28) break;
            j += 1;
        }
        const blurb = normalizeChalkboardTextForCanvas(descParts.join(' '))
            .replace(/^(?:[-*•]\s*)/, '')
            .slice(0, 42);
        // Prefer compact: "7/2 《節奏天國》NS/NS2 — 15 年回歸…"
        let bullet = titlePart;
        if (blurb && !titlePart.includes(blurb.slice(0, 10))) {
            bullet = `${titlePart} — ${blurb}`;
        }
        bullets.push(bullet.slice(0, 96));
        if (bullets.length >= 7) break;
    }

    if (bullets.length < 2) return null;

    const trendLine = sourceLines.find((line) => /趨勢總結|trend/i.test(line));
    if (trendLine) {
        const trend = normalizeChalkboardTextForCanvas(trendLine)
            .replace(/^趨勢總結\s*[:：]?\s*/i, '')
            .replace(/^trend\s*[:：]?\s*/i, '')
            .slice(0, 72);
        if (trend) bullets.push((currentLocale === 'en-US' ? `Trend: ${trend}` : `趨勢：${trend}`).slice(0, 96));
    } else {
        bullets.push(
            currentLocale === 'en-US'
                ? `${bullets.length} releases highlighted this month.`
                : `共整理 ${bullets.length} 款本月新作重點。`
        );
    }

    return {
        title: currentLocale === 'en-US' ? 'New games this month' : '本月新作速覽',
        bullets: normalizeChalkboardBulletsForCanvas(bullets, 8, 96),
        layout: 'list',
        position: 'full',
        clear: true,
    };
}

function normalizeChalkboardTextForCanvas(value = '') {
    return String(value || '')
        .replace(/\[(?:ACTION|SUGGEST)[\s\S]*?\]/gi, '')
        .replace(/```[\s\S]*?```/g, '')
        .replace(/^\s*[-*]\s+/gm, '')
        .replace(/^\s*\d+\.\s+/gm, '')
        .replace(/[#>*_`]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function getChalkboardLayoutLimits(layout = '', title = '') {
    const kind = String(layout || '').toLowerCase();
    const isExpanded = kind === 'news' || kind === 'list'
        || /(?:新聞|news|新作|遊戲|releases?)/i.test(String(title || ''));
    return {
        maxBullets: isExpanded ? 8 : 4,
        maxChars: isExpanded ? 96 : 64,
    };
}

function normalizeChalkboardBulletsForCanvas(lines = [], limit = 4, maxChars = 64) {
    const seen = new Set();
    return markdownTableToChalkLines(lines)
        .map((line) => normalizeChalkboardTextForCanvas(line).slice(0, Math.max(24, maxChars)))
        .filter((line) => {
            const key = line.replace(/\s+/g, '').toLowerCase();
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
        })
        .slice(0, limit);
}

async function applyAgentChalkboardDraft(draft, options = {}) {
    if (!draft || options.signal?.aborted) return;
    const remoteSessionId = String(options.remoteSessionId || '');
    if (remoteSessionId) {
        const remoteSession = getActiveRemoteSession();
        if (selectedRemoteSessionId !== remoteSessionId || remoteSession?.id !== remoteSessionId || remoteSession.status !== 'active') return;
    }
    const collaborativeDraft = normalizeCollaborativeChalkboardDraft(draft, options);
    const title = normalizeChalkboardTextForCanvas(collaborativeDraft.title || '').slice(0, 52);
    const { maxBullets, maxChars } = getChalkboardLayoutLimits(collaborativeDraft.layout, title);
    const bullets = Array.isArray(collaborativeDraft.bullets)
        ? normalizeChalkboardBulletsForCanvas(collaborativeDraft.bullets, maxBullets, maxChars)
        : [];
    if (!title && bullets.length === 0) return;

    const generation = ++agentChalkboardDraftGeneration;
    const isCurrent = () => {
        if (generation !== agentChalkboardDraftGeneration || options.signal?.aborted) return false;
        if (!remoteSessionId) return true;
        const remoteSession = getActiveRemoteSession();
        return selectedRemoteSessionId === remoteSessionId
            && remoteSession?.id === remoteSessionId
            && remoteSession.status === 'active';
    };

    try {
        let normalizedDraft = {
            title,
            bullets,
            position: collaborativeDraft.position,
            clear: collaborativeDraft.clear,
            replaceLane: collaborativeDraft.replaceLane,
            layout: collaborativeDraft.layout,
        };
        try {
            const normalized = await api('/api/chalkboard/draft', {
                method: 'POST',
                body: normalizedDraft,
                signal: options.signal,
            });
            if (!isCurrent()) return;
            if (normalized.success && normalized.draft) {
                normalizedDraft = normalizeCollaborativeChalkboardDraft(normalized.draft, options);
            }
        } catch (err) {
            if (!isCurrent() || err?.name === 'AbortError') return;
            // fallback: still render locally even if draft API is unavailable
        }

        if (!isCurrent()) return;
        openTab('chalkboard');
        const renderDraft = (attempt = 0) => {
            if (!isCurrent()) return;
            if (!chalkboardState.ctx || chalkboardState.cssWidth <= 0 || chalkboardState.cssHeight <= 0) {
                if (attempt < 8) {
                    setTimeout(() => runRenderDraft(attempt + 1), 120);
                }
                return;
            }
            resizeChalkboardCanvas();
            if (!isCurrent() || !chalkboardState.ctx) return;
            if (!chalkboardState.hasInteracted) {
                activateChalkboard();
            }
            if (normalizedDraft.clear !== false && chalkboardState.hasUserContent) {
                createChalkboardPage({ preserveAgentDraft: true });
            }
            resetPendingChalkState();
            pushChalkHistory();
            const clear = normalizedDraft.clear !== false;
            if (clear) {
                clearChalkboardSurface();
            } else if (normalizedDraft.replaceLane !== false && (normalizedDraft.position === 'left' || normalizedDraft.position === 'right')) {
                clearChalkboardLane(normalizedDraft.position);
            }

            const finalTitle = normalizeChalkboardTextForCanvas(normalizedDraft.title || title || 'Chalkboard Draft').slice(0, 52);
            const layoutKind = String(normalizedDraft.layout || collaborativeDraft.layout || '').toLowerCase();
            const isDenseList = layoutKind === 'news' || layoutKind === 'list';
            const finalLimits = getChalkboardLayoutLimits(layoutKind, finalTitle);
            const finalBullets = Array.isArray(normalizedDraft.bullets)
                ? normalizeChalkboardBulletsForCanvas(normalizedDraft.bullets, finalLimits.maxBullets, finalLimits.maxChars)
                : bullets;
            showChalkboardFloatHint(finalTitle);

            const pos = normalizedDraft.position || 'full';
            let padX = 34;
            let maxWidth = Math.max(280, chalkboardState.cssWidth - 68);

            if (pos === 'right') {
                padX = chalkboardState.cssWidth / 2 + 20;
                maxWidth = Math.max(200, chalkboardState.cssWidth / 2 - 40);
            } else if (pos === 'left') {
                maxWidth = Math.max(200, chalkboardState.cssWidth / 2 - 40);
            }

            // list/news: denser type so 7+1 game rows fit; overflow spills to next page
            const titleFontSize = isDenseList ? 24 : 28;
            const bodyFontSize = isDenseList ? 18 : 22;
            const bodyLineHeight = isDenseList ? 22 : 28;
            const bodyGap = isDenseList ? 6 : 10;
            const titleStep = isDenseList ? 34 : 40;
            const bottomPad = 28;
            const pageBottom = Math.max(180, chalkboardState.cssHeight - bottomPad);

            const linesToDraw = finalBullets.length > 0
                ? finalBullets
                : [currentLocale === 'en-US' ? 'No bullet points. See chat panel for details.' : '暫無條列摘要，請看右側聊天內容。'];

            const drawTitleBlock = (titleText, pageLabel = '') => {
                let cursorY = 54;
                const label = pageLabel ? `${titleText} ${pageLabel}` : titleText;
                drawChalkText(label, padX, cursorY, {
                    font: `700 ${titleFontSize}px "Comic Sans MS", "Bradley Hand", "Segoe Print", cursive`,
                    color: '#f4efe2',
                    alpha: 0.95,
                });
                return cursorY + titleStep;
            };

            let cursorY = drawTitleBlock(finalTitle);
            let pageIndex = 1;
            linesToDraw.forEach((line, lineIndex) => {
                // Estimate wrapped height before drawing; if it would overflow, open a new page
                const estimatedWrap = Math.max(1, Math.ceil(String(line || '').length / Math.max(18, Math.floor(maxWidth / (bodyFontSize * 0.85)))));
                const estimatedHeight = Math.max(bodyLineHeight + bodyGap, estimatedWrap * bodyLineHeight + bodyGap);
                if (cursorY + estimatedHeight > pageBottom && lineIndex > 0) {
                    markChalkboardUserContent(true);
                    persistActiveChalkboardPage();
                    createChalkboardPage({ preserveAgentDraft: true });
                    pageIndex += 1;
                    cursorY = drawTitleBlock(
                        finalTitle,
                        currentLocale === 'en-US' ? `(p.${pageIndex})` : `（續 ${pageIndex}）`
                    );
                }
                const wrappedLines = drawWrappedChalkText(
                    line,
                    padX,
                    cursorY,
                    maxWidth,
                    bodyLineHeight,
                    {
                        font: `600 ${bodyFontSize}px "Comic Sans MS", "Bradley Hand", "Segoe Print", cursive`,
                        color: '#eef0df',
                        alpha: 0.9,
                    }
                );
                cursorY += Math.max(bodyLineHeight + bodyGap, wrappedLines * bodyLineHeight + bodyGap);
            });
            markChalkboardUserContent(true);
            addUILog(
                currentLocale === 'en-US'
                    ? `Agent draft rendered on Chalkboard${pageIndex > 1 ? ` (${pageIndex} pages)` : ''}.`
                    : `已將 Agent 摘要寫入 Chalkboard${pageIndex > 1 ? `（共 ${pageIndex} 頁）` : ''}。`,
                'success'
            );
        };
        const runRenderDraft = (attempt = 0) => {
            try {
                renderDraft(attempt);
            } catch (err) {
                if (isCurrent()) console.error('[Chalkboard Draft] failed:', err);
            }
        };
        requestAnimationFrame(() => runRenderDraft(0));
    } catch (err) {
        if (isCurrent()) console.error('[Chalkboard Draft] failed:', err);
    }
}

function extractChalkboardControlFromReply(text = '') {
    const raw = String(text || '');
    const marker = '##CHALKBOARD##';
    const endMarker = '##ENDCHALKBOARD##';
    const markerIndex = raw.indexOf(marker);
    if (markerIndex < 0) {
        return {
            displayText: raw.trim(),
            draft: null,
        };
    }

    const before = raw.slice(0, markerIndex);
    const afterMarker = raw.slice(markerIndex + marker.length);
    const endIndex = afterMarker.indexOf(endMarker);
    const blockText = (endIndex >= 0 ? afterMarker.slice(0, endIndex) : afterMarker).trim();
    const after = endIndex >= 0 ? afterMarker.slice(endIndex + endMarker.length) : '';
    const displayText = `${before}\n${after}`.replace(/\n{3,}/g, '\n\n').trim()
        || (currentLocale === 'en-US' ? 'Key points were written to Chalkboard.' : '重點已寫到 Chalkboard。');

    const rawLines = blockText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (!rawLines.length) {
        return { displayText, draft: null };
    }

    let title = '';
    const bullets = [];
    let position = 'full';
    let clear = true;
    rawLines.forEach((line) => {
        if (!title && /^title\s*:/i.test(line)) {
            title = line.replace(/^title\s*:/i, '').trim();
            return;
        }
        if (/^position\s*:/i.test(line)) {
            position = line.replace(/^position\s*:/i, '').trim().toLowerCase();
            return;
        }
        if (/^clear\s*:/i.test(line)) {
            clear = line.replace(/^clear\s*:/i, '').trim().toLowerCase() !== 'false';
            return;
        }
        if (/^[-*]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
            bullets.push(line.replace(/^[-*]\s+/, '').replace(/^\d+\.\s+/, '').trim());
            return;
        }
        if (!title) {
            title = line.replace(/^#{1,3}\s+/, '').trim();
        } else {
            bullets.push(line);
        }
    });

    const compactBullets = normalizeChalkboardBulletsForCanvas(bullets, 8, 96);
    const finalTitle = (title || (currentLocale === 'en-US' ? 'AI Chalkboard Notes' : 'AI 黑板重點')).slice(0, 52);
    const draft = compactBullets.length > 0
        ? {
            title: normalizeChalkboardTextForCanvas(finalTitle).slice(0, 52),
            bullets: compactBullets,
            position,
            clear,
            layout: compactBullets.length >= 5 ? 'list' : '',
        }
        : null;
    return {
        displayText,
        draft,
    };
}

function shouldAutoDraftChalkboard(userText = '', replyText = '') {
    const combined = `${userText || ''}\n${replyText || ''}`;
    if (/##CHALKBOARD##/i.test(replyText || '')) return false;
    if (/(黑板|chalkboard|畫|draw|流程|計畫|比較|整理|摘要|查詢|天氣|物價|新聞|步驟|plan|compare|summary|research|weather|price|news|steps)/i.test(combined)) {
        return true;
    }
    const lineCount = String(replyText || '').split(/\r?\n/).filter((line) => line.trim()).length;
    return String(replyText || '').length > 420 || lineCount >= 5;
}

function buildAutoChalkboardDraft(userText = '', replyText = '') {
    if (!shouldAutoDraftChalkboard(userText, replyText)) return null;
    const sourceLines = String(replyText || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const gameReleaseTableDraft = buildGameReleaseTableDraft(sourceLines);
    if (gameReleaseTableDraft) return gameReleaseTableDraft;
    const gameListDraft = buildGameDiscoveryListDraft(userText, replyText);
    if (gameListDraft) return gameListDraft;
    const isNewsSummary = /(新聞|news|今日|today|本日|latest|新遊戲|新作)/i.test(`${userText}\n${replyText}`);
    if (isNewsSummary) {
        const headlines = sourceLines
            .filter((line) => (
                /^\s*(?:[-*•]\s*)?\*\*.+\*\*$/.test(line)
                || /^\s*(?:[-*•]\s*)?(?:\d+[.)、]|[\d\uFE0F\u20E3]+)\s+/.test(line)
                || isGameEntryTitleLine(line)
            ))
            .map((line) => normalizeChalkboardTextForCanvas(line)
                .replace(/^(?:[-*•]\s*)?[\d\uFE0F\u20E3\s]+[.)、:：]?\s*/, '')
                .slice(0, 90))
            .filter((line) => line && !/(一句話總結|one.?line summary|趨勢總結|資料來源)/i.test(line))
            .slice(0, 7);
        const summaryLine = sourceLines.find((line) => /(一句話總結|one.?line summary|趨勢總結)/i.test(line));
        const summary = summaryLine
            ? normalizeChalkboardTextForCanvas(summaryLine)
                .replace(/^(?:一句話總結|趨勢總結|one.?line summary)\s*[:：]?\s*/i, '')
                .slice(0, 90)
            : '';
        const bullets = normalizeChalkboardBulletsForCanvas([...headlines, summary].filter(Boolean), 8, 96);
        if (headlines.length >= 2) {
            return {
                title: currentLocale === 'en-US' ? 'News at a glance' : '新聞重點速覽',
                bullets,
                layout: 'news',
                position: 'full',
                clear: true,
            };
        }
    }
    const plain = String(replyText || '')
        .replace(/```[\s\S]*?```/g, '')
        .replace(/\[(?:ACTION|SUGGEST)[\s\S]*?\]/gi, '')
        .replace(/[#>*_`]/g, '')
        .trim();
    // Prefer content lines over generic intros when splitting
    const sentences = plain
        .split(/\r?\n|(?<=[。！？!?])\s*/)
        .map((line) => line.trim())
        .filter((line) => line && !/^(以下是|重點遊戲清單|資料來源)/i.test(line));
    const lines = normalizeChalkboardBulletsForCanvas(sentences, 6, 80);
    if (!lines.length) return null;
    return {
        title: currentLocale === 'en-US' ? 'AI Summary' : 'AI 摘要',
        bullets: lines,
        layout: lines.length >= 5 ? 'list' : '',
        position: 'full',
        clear: true,
    };
}

function drawWrappedChalkText(text, x, y, maxWidth, lineHeight, options) {
    const ctx = chalkboardState.ctx;
    if (!ctx) return 0;

    ctx.save();
    ctx.font = options.font;
    const chars = Array.from(text);
    let line = '';
    let currentY = y;
    let lineCount = 0;

    chars.forEach(char => {
        const testLine = line + char;
        if (line && ctx.measureText(testLine).width > maxWidth) {
            drawChalkText(line, x, currentY, options);
            line = char;
            currentY += lineHeight;
            lineCount += 1;
        } else {
            line = testLine;
        }
    });

    if (line) {
        drawChalkText(line, x, currentY, options);
        lineCount += 1;
    }
    ctx.restore();
    return lineCount;
}

async function requestPendingChalkText() {
    const confirmed = await openTextToolModal();
    if (!confirmed) return false;

    const content = String(textToolContent?.value || '').trim();
    if (!content) return false;

    const baseFontFamily = textToolFontFamily?.value || '"DFKai-SB", "BiauKai", serif';
    const fontStyle = textToolFontStyle?.value || 'chalk';
    const fontFamily = buildTextFontFamily(baseFontFamily, fontStyle);
    const fontSizeValue = Number(textToolFontSize?.value || 28);
    const fontSize = Math.max(14, Math.min(160, Number.isFinite(fontSizeValue) ? fontSizeValue : 28));
    const color = textToolColor?.value || '#f5f1e8';
    const align = textToolAlign?.value || 'left';
    const bold = textToolBold?.checked !== false;
    const italic = Boolean(textToolItalic?.checked);
    const fontWeight = bold ? '700' : '400';
    const fontVariant = italic ? 'italic' : 'normal';

    chalkboardState.textToolSettings = {
        content,
        fontFamily: baseFontFamily,
        fontStyle,
        fontSize,
        color,
        align,
        bold,
        italic
    };

    const lines = content
        .split(/\r?\n/)
        .map(line => line.trimEnd())
        .filter(Boolean);

    if (!lines.length) return false;
    const lineHeight = Math.round(fontSize * 1.35);
    const font = `${fontVariant} ${fontWeight} ${fontSize}px ${fontFamily}`;
    const width = measureChalkTextWidth(lines, font);
    const height = Math.max(fontSize, lines.length * lineHeight);
    const previewPadding = Math.max(6, Math.round(fontSize * 0.18));
    const previewCanvas = createTextPreviewCanvas(lines, width, height, font, lineHeight, color, previewPadding, align);

    chalkboardState.pendingText = {
        lines,
        fontSize,
        baseFontSize: fontSize,
        lineHeight,
        baseLineHeight: lineHeight,
        textWidth: width,
        baseTextWidth: width,
        textHeight: height,
        baseTextHeight: height,
        baseWidth: width + (previewPadding * 2),
        baseHeight: height + (previewPadding * 2),
        font,
        fontFamily,
        fontWeight,
        fontVariant,
        color,
        align,
        bold,
        italic,
        previewCanvas,
        previewPadding
    };
    chalkboardState.pendingTextRect = null;
    chalkboardState.pendingTextSnapshot = createCanvasSnapshot();
    chalkboardState.pendingTextPreviewUrl = previewCanvas.toDataURL('image/png');
    hidePendingTextBox();

    updatePlacementGuide(chalkboardState.hoverPoint || {
        x: chalkboardState.cssWidth / 2,
        y: chalkboardState.cssHeight / 2
    });
    return true;
}

function createTextPreviewCanvas(lines, width, height, font, lineHeight, color, padding, align = 'left') {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(width + (padding * 2)));
    canvas.height = Math.max(1, Math.ceil(height + (padding * 2)));
    const ctx = canvas.getContext('2d');
    ctx.font = font;
    ctx.textBaseline = 'top';
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.96;

    lines.forEach((line, index) => {
        const y = padding + (index * lineHeight);
        const lineWidth = ctx.measureText(line).width;
        // 檢測是否包含中文字符，如果有則添加補償
        const hasChinese = /[\u4e00-\u9fff]/.test(line);
        const compensatedLineWidth = hasChinese ? lineWidth * 1.05 : lineWidth;
        let x = padding;
        if (align === 'center') {
            x = padding + Math.max(0, (width - compensatedLineWidth) / 2);
        } else if (align === 'right') {
            x = padding + Math.max(0, width - compensatedLineWidth);
        }
        ctx.fillText(line, x, y);
        ctx.globalAlpha = 0.18;
        ctx.fillText(line, x + 1.4, Math.max(0, y - 0.8));
        ctx.globalAlpha = 0.96;
    });

    return canvas;
}

function drawChalkText(text, x, y, options) {
    const ctx = chalkboardState.ctx;
    if (!ctx) return;

    ctx.save();
    ctx.font = options.font;
    ctx.textBaseline = options.baseline || 'alphabetic';
    ctx.fillStyle = options.color;
    ctx.globalAlpha = options.alpha ?? 0.9;
    ctx.fillText(text, x, y);
    ctx.globalAlpha = 0.18;
    ctx.fillText(text, x + 1.4, y - 0.8);
    ctx.restore();
}

function measureChalkTextWidth(lines, font) {
    const ctx = chalkboardState.ctx;
    if (!ctx) return 160;

    ctx.save();
    ctx.font = font;
    let width = 0;
    lines.forEach(line => {
        const lineWidth = ctx.measureText(line).width;
        // 檢測是否包含中文字符，如果有則添加補償
        const hasChinese = /[\u4e00-\u9fff]/.test(line);
        const compensatedWidth = hasChinese ? lineWidth * 1.05 : lineWidth;
        width = Math.max(width, compensatedWidth);
    });
    ctx.restore();
    return Math.max(48, Math.ceil(width));
}

function getImagePlacementRect(point) {
    const img = chalkboardState.pendingImage;
    if (!img) return null;

    const naturalWidth = Math.max(1, img.naturalWidth || img.width || 1);
    const naturalHeight = Math.max(1, img.naturalHeight || img.height || 1);
    const maxWidth = Math.min(chalkboardState.cssWidth * 0.26, 220);
    const minWidth = 72;
    const guideWidth = Math.max(minWidth, Math.min(maxWidth, naturalWidth));
    const guideHeight = Math.max(54, guideWidth * (naturalHeight / naturalWidth));
    const boundedWidth = Math.min(guideWidth, chalkboardState.cssWidth);
    const boundedHeight = Math.min(guideHeight, chalkboardState.cssHeight);
    const left = Math.max(0, Math.min(point.x - boundedWidth / 2, chalkboardState.cssWidth - boundedWidth));
    const top = Math.max(0, Math.min(point.y - boundedHeight / 2, chalkboardState.cssHeight - boundedHeight));

    return {
        left,
        top,
        width: boundedWidth,
        height: boundedHeight
    };
}

function getTextPlacementRect(point) {
    const block = chalkboardState.pendingText;
    if (!block) return null;

    const boundedWidth = Math.min(block.baseWidth, chalkboardState.cssWidth);
    const boundedHeight = Math.min(block.baseHeight, chalkboardState.cssHeight);
    const left = Math.max(0, Math.min(point.x - boundedWidth / 2, chalkboardState.cssWidth - boundedWidth));
    const top = Math.max(0, Math.min(point.y - boundedHeight / 2, chalkboardState.cssHeight - boundedHeight));

    return {
        left,
        top,
        width: boundedWidth,
        height: boundedHeight
    };
}

function placePendingTextAt(point) {
    const rect = getTextPlacementRect(point);
    if (!rect) return;
    chalkboardState.pendingTextRect = rect;
    refreshPendingTextPreview();
    hidePlacementGuide();
    syncPendingTextBox();
}

function getTextBoxHit(point) {
    const rect = chalkboardState.pendingTextRect;
    if (!rect) return null;

    const margin = 12;
    const nearLeft = Math.abs(point.x - rect.left) <= margin;
    const nearRight = Math.abs(point.x - (rect.left + rect.width)) <= margin;
    const nearTop = Math.abs(point.y - rect.top) <= margin;
    const nearBottom = Math.abs(point.y - (rect.top + rect.height)) <= margin;
    const withinX = point.x >= rect.left && point.x <= rect.left + rect.width;
    const withinY = point.y >= rect.top && point.y <= rect.top + rect.height;

    if (nearTop && nearLeft) return 'nw';
    if (nearTop && nearRight) return 'ne';
    if (nearBottom && nearRight) return 'se';
    if (nearBottom && nearLeft) return 'sw';
    if (nearTop && withinX) return 'n';
    if (nearBottom && withinX) return 's';
    if (nearLeft && withinY) return 'w';
    if (nearRight && withinY) return 'e';
    if (withinX && withinY) return 'move';
    return null;
}

function updatePendingTextRect(point) {
    const interaction = chalkboardState.textManipulation;
    const rect = interaction?.originRect;
    if (!interaction || !rect) return;

    const dx = point.x - interaction.originPoint.x;
    const dy = point.y - interaction.originPoint.y;
    const minWidth = Math.max(60, (chalkboardState.pendingText?.baseWidth || 60) * 0.5);
    const minHeight = Math.max(32, (chalkboardState.pendingText?.baseHeight || 32) * 0.5);
    let nextLeft = rect.left;
    let nextTop = rect.top;
    let nextWidth = rect.width;
    let nextHeight = rect.height;

    if (interaction.mode === 'move') {
        nextLeft = rect.left + dx;
        nextTop = rect.top + dy;
    } else {
        const handle = interaction.handle || 'se';
        let right = interaction.anchorRight ?? (rect.left + rect.width);
        let bottom = interaction.anchorBottom ?? (rect.top + rect.height);

        if (handle.includes('w')) {
            nextLeft = Math.min(point.x, right - minWidth);
        }
        if (handle.includes('e')) {
            nextLeft = interaction.anchorLeft ?? rect.left;
            right = Math.max(nextLeft + minWidth, point.x);
        }
        if (handle.includes('n')) {
            nextTop = Math.min(point.y, bottom - minHeight);
        }
        if (handle.includes('s')) {
            nextTop = interaction.anchorTop ?? rect.top;
            bottom = Math.max(nextTop + minHeight, point.y);
        }

        nextWidth = right - nextLeft;
        nextHeight = bottom - nextTop;
    }

    nextWidth = Math.max(minWidth, Math.min(nextWidth, chalkboardState.cssWidth));
    nextHeight = Math.max(minHeight, Math.min(nextHeight, chalkboardState.cssHeight));
    nextLeft = Math.max(0, Math.min(nextLeft, chalkboardState.cssWidth - nextWidth));
    nextTop = Math.max(0, Math.min(nextTop, chalkboardState.cssHeight - nextHeight));

    chalkboardState.pendingTextRect = {
        left: nextLeft,
        top: nextTop,
        width: nextWidth,
        height: nextHeight
    };
    refreshPendingTextPreview();
    syncPendingTextBox();
}

function syncPendingTextBox() {
    if (!chalkTextBox || !chalkboardState.pendingText || !chalkboardState.pendingTextRect) {
        hidePendingTextBox();
        return;
    }

    const rect = chalkboardState.pendingTextRect;
    chalkTextBox.style.left = `${rect.left}px`;
    chalkTextBox.style.top = `${rect.top}px`;
    chalkTextBox.style.width = `${rect.width}px`;
    chalkTextBox.style.height = `${rect.height}px`;
    chalkTextBox.classList.add('visible');
    if (chalkboardState.pendingTextSnapshot) {
        restoreCanvasSnapshot(chalkboardState.pendingTextSnapshot);
    }
    if (chalkTextBoxContent) {
        chalkTextBoxContent.src = chalkboardState.pendingTextPreviewUrl || '';
        chalkTextBoxContent.style.opacity = '0.96';
    }
}

function refreshPendingTextPreview() {
    const block = chalkboardState.pendingText;
    if (!block || !Array.isArray(block.lines) || !block.lines.length) return;
    const previewPadding = Math.max(6, Number(block.previewPadding) || 0);
    let previewWidth = Number(block.baseTextWidth || block.textWidth) || 1;
    let previewHeight = Number(block.baseTextHeight || block.textHeight) || 1;
    const baseTextWidth = Math.max(1, Number(block.baseTextWidth || block.textWidth) || 1);
    const baseTextHeight = Math.max(1, Number(block.baseTextHeight || block.textHeight) || 1);
    const baseFontSize = Math.max(8, Number(block.baseFontSize || block.fontSize) || 8);
    const baseLineHeight = Math.max(10, Number(block.baseLineHeight || block.lineHeight) || 10);
    let nextFontSize = baseFontSize;
    let nextLineHeight = baseLineHeight;
    if (chalkboardState.pendingTextRect) {
        const innerWidth = Math.max(1, chalkboardState.pendingTextRect.width - (previewPadding * 2));
        const innerHeight = Math.max(1, chalkboardState.pendingTextRect.height - (previewPadding * 2));
        const scaleX = innerWidth / baseTextWidth;
        const scaleY = innerHeight / baseTextHeight;
        const scale = Math.max(0.25, Math.min(scaleX, scaleY));
        nextFontSize = Math.max(8, Math.round(baseFontSize * scale));
        nextLineHeight = Math.max(10, Math.round(baseLineHeight * scale));
        previewWidth = innerWidth;
        previewHeight = innerHeight;
    }
    const fontVariant = block.fontVariant || (block.italic ? 'italic' : 'normal');
    const fontWeight = block.fontWeight || (block.bold ? '700' : '400');
    const fontFamily = block.fontFamily || (String(block.font || '').split('px ').slice(1).join('px ') || 'sans-serif');
    const dynamicFont = `${fontVariant} ${fontWeight} ${nextFontSize}px ${fontFamily}`;
    const previewCanvas = createTextPreviewCanvas(
        block.lines,
        previewWidth,
        previewHeight,
        dynamicFont,
        nextLineHeight,
        block.color,
        previewPadding,
        block.align || 'left'
    );
    block.previewCanvas = previewCanvas;
    block.font = dynamicFont;
    block.fontSize = nextFontSize;
    block.lineHeight = nextLineHeight;
    block.textWidth = previewWidth;
    block.textHeight = previewHeight;
    block.baseWidth = previewCanvas.width;
    block.baseHeight = previewCanvas.height;
    chalkboardState.pendingTextPreviewUrl = previewCanvas.toDataURL('image/png');
}

function hidePendingTextBox() {
    chalkTextBox?.classList.remove('visible');
    if (chalkTextBoxContent) {
        chalkTextBoxContent.removeAttribute('src');
    }
}

function commitPendingTextPlacement() {
    if (!chalkboardState.pendingText || !chalkboardState.pendingTextRect) return;
    invalidateAgentChalkboardDrafts();
    const snapshot = chalkboardState.pendingTextSnapshot || createCanvasSnapshot();
    pushChalkHistory(snapshot);
    restoreCanvasSnapshot(snapshot);
    const rect = chalkboardState.pendingTextRect;
    drawPlacedText(rect.left, rect.top, rect.width, rect.height, false);
    markChalkboardUserContent(true);
    chalkboardState.pendingText = null;
    chalkboardState.pendingTextRect = null;
    chalkboardState.pendingTextSnapshot = null;
    chalkboardState.pendingTextPreviewUrl = null;
    chalkboardState.textManipulation = null;
    hidePendingTextBox();
    chalkboardState.tool = 'chalk';
    syncChalkboardUI();
}

function updatePlacementGuide(point) {
    if (!chalkPlacementGuide || !point || chalkboardState.drawing || chalkboardState.pendingTextRect) {
        hidePlacementGuide();
        return;
    }

    let rect = null;
    if (chalkboardState.tool === 'image' && chalkboardState.pendingImage) {
        rect = getImagePlacementRect(point);
    } else if (chalkboardState.tool === 'text' && chalkboardState.pendingText) {
        rect = getTextPlacementRect(point);
    }

    if (!rect) {
        hidePlacementGuide();
        return;
    }

    chalkPlacementGuide.style.left = `${rect.left}px`;
    chalkPlacementGuide.style.top = `${rect.top}px`;
    chalkPlacementGuide.style.width = `${rect.width}px`;
    chalkPlacementGuide.style.height = `${rect.height}px`;
    chalkPlacementGuide.classList.add('visible');
}

function hidePlacementGuide() {
    chalkPlacementGuide?.classList.remove('visible');
}

function updateChalkboardCursor() {
    if (!chalkboardCanvas) return;
    if (chalkboardState.tool === 'none') {
        chalkboardCanvas.style.cursor = 'crosshair';
        return;
    }
    if (chalkboardState.tool === 'select') {
        chalkboardCanvas.style.cursor = 'crosshair';
        return;
    }
    if (chalkboardState.tool === 'image' && chalkboardState.pendingImage) {
        chalkboardCanvas.style.cursor = 'copy';
        return;
    }
    if (chalkboardState.tool === 'text' && chalkboardState.pendingText) {
        const hit = chalkboardState.pendingTextRect && chalkboardState.hoverPoint
            ? getTextBoxHit(chalkboardState.hoverPoint)
            : null;
        const cursorMap = {
            move: 'move',
            nw: 'nwse-resize',
            se: 'nwse-resize',
            ne: 'nesw-resize',
            sw: 'nesw-resize',
            n: 'ns-resize',
            s: 'ns-resize',
            e: 'ew-resize',
            w: 'ew-resize'
        };
        chalkboardCanvas.style.cursor = cursorMap[hit] || 'text';
        return;
    }
    hidePlacementGuide();
    if (chalkboardState.tool === 'eraser') {
        chalkboardCanvas.style.cursor = 'cell';
        return;
    }
    chalkboardCanvas.style.cursor = 'crosshair';
}

// ════════════════════════════════════════════════════════
//  INIT
// ════════════════════════════════════════════════════════
async function init() {
    loadAppMeta();
    // Ensure locale is loaded from localStorage before updating UI
    currentLocale = localStorage.getItem('ui_locale') || 'zh-TW';
    loadLocalChatSessions();
    updateLocaleUI();
    checkFirstRun();
    applyTheme(localStorage.getItem('theme') || 'dark');
    restoreLayout();
    setupResizers();
    setupEventListeners();
    setupChalkboard();
    setupSpeechRecognition();

    // 並行載入資料，不要等待啟動畫面
    await Promise.all([loadTodo(), loadRecommend(), loadSops(), loadSkills(), loadExps(), loadRemoteProfileAndState()]);
    renderLocalSessionControls();
    renderLocalChatMessages();
    updatePendingStatusRow();
    if (remoteStateInterval) clearInterval(remoteStateInterval);
    remoteStateInterval = setInterval(loadRemoteProfileAndState, 2000);

    // 硬體監控改為「顯示時才執行」，避免啟動延遲
    if (activeTab === 'hardware') {
        startHardwarePolling();
    }

    // 若有任務，自動開啟工作列表 (處理刷新時的需求)
    if (todoList.length > 0) {
        openTab('todolist');
    }

    // 隱藏啟動畫面（立即隱藏，不要延遲）
    hideSplash();

    startPolling();

    // 首次檢查 LLM 狀態（會觸發 bootstrap 或顯示歡迎訊息）
    await checkLLMStatus();
}

async function loadAppMeta() {
    const data = await api('/api/meta');
    if (data.success && statusVersion) {
        statusVersion.textContent = `Visual Agent v${data.version || 'dev'}`;
    }
    syncBrowserTabAvailability(!!data.browserAvailable);
}

function checkFirstRun() {
    const splashText = document.getElementById('splashText');
    if (!splashText) return;

    // 檢查 localStorage 標記
    const hasRun = localStorage.getItem('visual_agent_has_run');
    console.log('[Init] hasRun flag:', hasRun);

    if (!hasRun) {
        splashText.innerText = t('splash.firstRun');
    } else {
        splashText.innerText = t('splash.starting');
    }
}

function hideSplash() {
    const splash = document.getElementById('splashOverlay');
    if (splash && !splash.classList.contains('hidden')) {
        splash.classList.add('hidden');
        // 真正隱藏後才標記「已執行過」，確保下次進來才顯示「啟動中」
        localStorage.setItem('visual_agent_has_run', 'true');
        setTimeout(() => splash.style.display = 'none', 600);
    }
}

// ════════════════════════════════════════════════════════
//  DATA LOADING
// ════════════════════════════════════════════════════════
async function loadTodo() {
    const requestSeq = ++todoRequestSeq;
    const stateGeneration = todoStateGeneration;
    const data = await api('/api/todo');
    if (requestSeq !== todoRequestSeq || stateGeneration !== todoStateGeneration) return;
    if (data.success) applyTodoListSnapshot(data.todoList);
}

function applyTodoListSnapshot(tasks) {
    if (!Array.isArray(tasks)) return false;
    todoStateGeneration++;
    announceTaskStatusChanges(todoList, tasks);
    todoList = tasks;
    syncBrowserInstallQueuedFromTasks(todoList);
    syncKnownTaskStatuses(todoList);
    renderTodoList();
    return true;
}

function syncBrowserInstallQueuedFromTasks(tasks = []) {
    const activeInstallTask = (Array.isArray(tasks) ? tasks : []).find((task) =>
        String(task.skillId || '') === 'install_playwright_chromium'
        && ['pending', 'running'].includes(String(task.status || ''))
    );
    browserInstallQueued = Boolean(activeInstallTask) && !browserRuntimeReady;
}

async function loadRecommend() {
    const requestSeq = ++recommendRequestSeq;
    try {
        const data = await api('/api/recommend');
        if (requestSeq !== recommendRequestSeq) return;
        if (data.success && data.recommendList?.length > 0) {
            recommendList = data.recommendList;
            // 啟動載入與 sopChanged 後的刷新都會呼叫；資料未變就不重建推薦 / SOP / Skill
            // 三份清單，避免刷新打斷使用者正在操作的卡片（焦點、hover、展開狀態）。
            const signature = JSON.stringify(recommendList);
            if (signature !== lastRecommendSignature) {
                lastRecommendSignature = signature;
                renderSidebarTab();
            }
            hideSplash(); // 抓到資料後隱藏
        }
    } catch (e) {
        if (requestSeq !== recommendRequestSeq) return;
        console.error("Load recommend failed", e);
    }
}

async function loadSops() {
    const requestSeq = ++sopRequestSeq;
    try {
        const data = await api('/api/sops');
        if (requestSeq !== sopRequestSeq) return;
        if (data.success && Array.isArray(data.sops)) {
            sopsList = data.sops;
            // 與推薦清單相同的守則：內容未變就不重建側邊欄。
            const signature = JSON.stringify(sopsList);
            if (signature !== lastSopSignature) {
                lastSopSignature = signature;
                renderSidebarTab();
            }
        }
    } catch (e) {
        if (requestSeq !== sopRequestSeq) return;
        console.error('Load sops failed', e);
    }
}

function extractSuggestionsFromReply(text = '') {
    const raw = String(text || '');
    const match = raw.match(/\[SUGGEST:(.*?)\]/s);
    if (!match) {
        return {
            displayText: raw.trim(),
            suggestions: [],
        };
    }
    const body = String(match[1] || '').trim();
    const attrLabel = body.match(/button_text="(.*?)"/);
    const attrAction = body.match(/action="(.*?)"/);
    const attrSopId = body.match(/sop_id="(.*?)"/);
    const attrTaskId = body.match(/task_id="(.*?)"/);
    const attrMode = body.match(/mode="(.*?)"/);
    let suggestions;
    if (attrLabel) {
        suggestions = [{
            label: attrLabel[1],
            action: attrAction ? attrAction[1] : '',
            sopId: attrSopId ? attrSopId[1] : '',
            taskId: attrTaskId ? attrTaskId[1] : '',
            mode: attrMode ? attrMode[1] : '',
        }];
    } else {
        suggestions = body
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean)
            .map((label) => ({ label, action: '', sopId: '', taskId: '', mode: '' }));
    }
    return {
        displayText: raw.replace(/\[SUGGEST:.*?\]/g, '').replace(/\n{3,}/g, '\n\n').trim(),
        suggestions,
    };
}

function extractActionDirectivesFromReply(text = '') {
    const raw = String(text || '');
    const directives = [];
    const regex = /\[(?:ACTION\s*[:=]\s*|Action\s*=\s*)(.*?)\]/g;
    let match;
    while ((match = regex.exec(raw)) !== null) {
        const body = String(match[1] || '').trim();
        const nameMatch = body.match(/^([A-Za-z_]+)/);
        if (!nameMatch) continue;
        const getArg = (key) => {
            const m = body.match(new RegExp(`${key}="(.*?)"`));
            return m ? m[1] : '';
        };
        directives.push({
            type: nameMatch[1].toUpperCase(),
            sopId: getArg('sop_id'),
            taskId: getArg('task_id'),
            mode: getArg('mode'),
            path: getArg('path') || getArg('file_path'),
            url: getArg('url'),
            arguments: getArg('arguments') || getArg('args'),
        });
    }
    return directives;
}

function buildDirectiveDebugLabel(action = {}) {
    const normalized = String(action?.action || action?.type || '').trim().toLowerCase();
    const detail = action.sopId || action.taskId || action.mode || action.path || action.url || 'unknown';
    return `${normalized || 'unknown'}:${detail}`;
}

function resolveLanguageSopIdFromDirective(action = {}, contextText = '') {
    const haystack = [
        action.sopId,
        action.mode,
        action.language,
        action.arguments,
        action.label,
        contextText,
    ].filter(Boolean).join(' ').toLowerCase();
    if (/sys_lang_zh_cn|zh-cn|simplified chinese|\u7c21\u9ad4\u4e2d\u6587|\u7c21\u4e2d/.test(haystack)) return 'sys_lang_zh_cn';
    if (/sys_lang_zh_tw|zh-tw|traditional chinese|\u7e41\u9ad4\u4e2d\u6587|\u7e41\u4e2d/.test(haystack)) return 'sys_lang_zh_tw';
    if (/sys_lang_ja_jp|ja-jp|japanese|\u65e5\u6587|\u65e5\u8a9e/.test(haystack)) return 'sys_lang_ja_jp';
    if (/sys_lang_en_us|en-us|english|\u82f1\u6587|\u82f1\u8a9e/.test(haystack)) return 'sys_lang_en_us';
    return '';
}

function buildRemoteDirectiveExecutionKey(sessionId = '', action = {}) {
    const normalized = String(action?.action || action?.type || '').trim().toLowerCase();
    return [
        sessionId || 'no-session',
        normalized || 'unknown',
        action.sopId || '',
        action.taskId || '',
        action.mode || '',
        action.path || '',
        action.url || '',
        action.arguments || '',
    ].join('|');
}

function loadHandledRemoteDirectiveIds() {
    try {
        const stored = JSON.parse(localStorage.getItem('handled_remote_directive_ids') || '[]');
        return Array.isArray(stored) ? stored.filter((id) => typeof id === 'string').slice(-500) : [];
    } catch {
        return [];
    }
}

function persistHandledRemoteDirectiveIds() {
    localStorage.setItem('handled_remote_directive_ids', JSON.stringify([...handledRemoteAiActionMessageIds].slice(-500)));
}

function appendRemoteDirectiveConsent(session, message, directives) {
    const messageId = String(message.id || '');
    if (!messageId || !remoteChatMessages) return;
    const container = document.createElement('div');
    container.className = 'suggestion-buttons';
    const details = directives.map((item) => buildDirectiveDebugLabel(item)).join(', ');
    const status = document.createElement('span');
    status.className = 'directive-consent-status';

    if (handledRemoteAiActionMessageIds.has(messageId)) {
        status.textContent = currentLocale === 'en-US'
            ? `Confirmed remote directive [msg:${messageId}]: ${details}`
            : `已確認遠端指令 [msg:${messageId}]：${details}`;
        container.appendChild(status);
        remoteChatMessages.appendChild(container);
        return;
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'suggestion-btn';
    button.textContent = currentLocale === 'en-US'
        ? `Confirm remote action${directives.length > 1 ? 's' : ''}: ${details}`
        : `確認執行遠端動作：${details}`;
    button.addEventListener('click', async () => {
        button.disabled = true;
        handledRemoteAiActionMessageIds.add(messageId);
        persistHandledRemoteDirectiveIds();
        status.textContent = currentLocale === 'en-US' ? 'Executing after local confirmation…' : '本機確認後執行中…';
        try {
            for (const directive of directives) {
                if (shouldSkipDuplicateRemoteDirective(session.id, directive)) {
                    addUILog(currentLocale === 'en-US'
                        ? `Skipped duplicate remote directive: ${buildDirectiveDebugLabel(directive)}`
                        : `已略過重複的遠端指令：${buildDirectiveDebugLabel(directive)}`, 'warn');
                    continue;
                }
                const result = await handleDirectiveAction(directive);
                if (result?.summary) addUILog(result.summary, 'success');
            }
            status.textContent = currentLocale === 'en-US' ? 'Remote action confirmed and started.' : '遠端動作已確認並啟動。';
        } catch (error) {
            handledRemoteAiActionMessageIds.delete(messageId);
            persistHandledRemoteDirectiveIds();
            button.disabled = false;
            status.textContent = error.message || 'Remote AI action failed';
            addUILog(status.textContent, 'error');
        }
    });
    container.append(button, status);
    remoteChatMessages.appendChild(container);
}

function shouldSkipDuplicateRemoteDirective(sessionId = '', action = {}) {
    const key = buildRemoteDirectiveExecutionKey(sessionId, action);
    const now = Date.now();
    const lastSeen = recentRemoteDirectiveExecutions.get(key) || 0;
    if (now - lastSeen < REMOTE_DIRECTIVE_DEDUP_WINDOW_MS) {
        return true;
    }
    recentRemoteDirectiveExecutions.set(key, now);
    if (recentRemoteDirectiveExecutions.size > 200) {
        for (const [entryKey, timestamp] of recentRemoteDirectiveExecutions.entries()) {
            if (now - timestamp > REMOTE_DIRECTIVE_DEDUP_WINDOW_MS * 4) {
                recentRemoteDirectiveExecutions.delete(entryKey);
            }
        }
    }
    return false;
}

async function loadSkills() {
    const requestSeq = ++skillRequestSeq;
    try {
        const data = await api('/api/skills');
        if (requestSeq !== skillRequestSeq) return;
        if (data.success && Array.isArray(data.skills)) {
            skillsList = data.skills;
            // 與推薦清單相同的守則：內容未變就不重建側邊欄。
            const signature = JSON.stringify(skillsList);
            if (signature !== lastSkillSignature) {
                lastSkillSignature = signature;
                renderSidebarTab();
            }
        }
    } catch (e) {
        if (requestSeq !== skillRequestSeq) return;
        console.error('Load skills failed', e);
    }
}

async function queueSopTaskById(sopId = '', executeNow = false) {
    const target = sopsList.find((item) => item.id === sopId);
    if (!target) throw new Error(`SOP not found: ${sopId}`);
    const action = target.recommendedAction || 'install';
    const existingTask = [...todoList].reverse().find((item) => item.skillId === target.id && item.action === action && ['pending', 'running'].includes(item.status));
    if (existingTask) {
        if (executeNow && existingTask.status === 'pending') {
            await executeTask(existingTask.id);
        }
        return { task: existingTask, reused: true };
    }
    const localized = getLocalizedItem(target);
    const data = await api('/api/todo', {
        method: 'POST',
        body: {
            title: localized.name,
            description: localized.description || '',
            category: localized.category || 'Maintenance',
            skillId: target.id,
            action,
        }
    });
    if (!data.success) throw new Error(data.error || 'Failed to create task');
    applyTodoListSnapshot(data.todoList);
    const task = data.task || data.todoList?.[data.todoList.length - 1];
    if (executeNow && task?.id) {
        await executeTask(task.id);
    }
    return { task, reused: false };
}

async function handleDirectiveAction(action = {}) {
    const normalized = String(action?.action || action?.type || '').trim().toLowerCase();
    if (normalized === 'install_sop') {
        addUILog(currentLocale === 'en-US'
            ? `▶ Remote directive: install_sop (${action.sopId || 'unknown'})`
            : `▶ 遠端指令：install_sop（${action.sopId || 'unknown'}）`, 'info');
        const { task, reused } = await queueSopTaskById(action.sopId, true);
        if (task?.id) await loadTodo();
        return {
            success: true,
            summary: currentLocale === 'en-US'
                ? `${reused ? 'Reused' : 'Started'} SOP task: ${task?.title || action.sopId}`
                : `${reused ? '沿用' : '已開始'} SOP 任務：${task?.title || action.sopId}`,
        };
    }
    if (normalized === 'add_task') {
        addUILog(currentLocale === 'en-US'
            ? `＋ Remote directive: add_task (${action.sopId || 'unknown'})`
            : `＋ 遠端指令：add_task（${action.sopId || 'unknown'}）`, 'info');
        const { task, reused } = await queueSopTaskById(action.sopId, false);
        await loadTodo();
        return {
            success: true,
            summary: currentLocale === 'en-US'
                ? `${reused ? 'Reused' : 'Added'} task: ${task?.title || action.sopId}`
                : `${reused ? '沿用' : '已加入'}任務：${task?.title || action.sopId}`,
        };
    }
    if (normalized === 'execute_task' && action.taskId) {
        const targetTask = todoList.find((item) => item.id === action.taskId);
        if (!targetTask) throw new Error(`Task not found: ${action.taskId}`);
        addUILog(currentLocale === 'en-US'
            ? `▶ Remote directive: execute_task (${targetTask.title})`
            : `▶ 遠端指令：execute_task（${targetTask.title}）`, 'info');
        await executeTask(action.taskId);
        return {
            success: true,
            summary: currentLocale === 'en-US'
                ? `Started task: ${targetTask.title}`
                : `已開始任務：${targetTask.title}`,
        };
    }
    if (normalized === 'computer_use') {
        const languageSopId = /install[_-]?language[_-]?pack/i.test(action.mode || '')
            ? resolveLanguageSopIdFromDirective(action, action.contextText || '')
            : '';
        if (languageSopId) {
            addUILog(currentLocale === 'en-US'
                ? `＋ Remote directive converted to task (${languageSopId})`
                : `＋ 遠端指令已轉為工作清單任務（${languageSopId}）`, 'info');
            const { task, reused } = await queueSopTaskById(languageSopId, false);
            await loadTodo();
            return {
                success: true,
                summary: currentLocale === 'en-US'
                    ? `${reused ? 'Reused' : 'Added'} task: ${task?.title || languageSopId}. Please run it from the task list when ready.`
                    : `${reused ? '沿用' : '已加入'}任務：${task?.title || languageSopId}。請到工作清單確認後再執行。`,
            };
        }
        addUILog(currentLocale === 'en-US'
            ? `🧭 Remote directive: computer_use (${action.mode || 'unknown'})`
            : `🧭 遠端指令：computer_use（${action.mode || 'unknown'}）`, 'info');
        const result = await api('/api/agent/computer-use', {
            method: 'POST',
            body: {
                mode: action.mode || '',
                sopId: action.sopId || '',
                path: action.path || '',
                filePath: action.path || '',
                url: action.url || '',
                arguments: action.arguments || '',
                vmSafeByDefault: false,
            }
        });
        if (result?.success && result?.result?.taskId) {
            await executeTask(result.result.taskId);
        }
        if (!result?.success) {
            throw new Error(result?.error || result?.result?.error || 'Computer Use failed');
        }
        return {
            success: true,
            summary: currentLocale === 'en-US'
                ? `Computer Use executed${result?.result?.mode ? ` (${result.result.mode})` : ''}.`
                : `已執行 Computer Use${result?.result?.mode ? `（${result.result.mode}）` : ''}。`,
        };
    }
    throw new Error(`Unsupported directive action: ${normalized || 'unknown'}`);
}

let sidebarRefreshTimer = null;
function refreshSidebarDataSoon() {
    if (sidebarRefreshTimer) clearTimeout(sidebarRefreshTimer);
    sidebarRefreshTimer = setTimeout(() => {
        sidebarRefreshTimer = null;
        loadRecommend();
        loadSops();
        loadSkills();
    }, 250);
}

function startPolling() {
    if (pollingInterval) clearInterval(pollingInterval);
    pollingInterval = setInterval(async () => {
        // 嘗試載入資料，但不應該阻塞後續的 Log 與 AI 狀態檢查
        if (!recommendList || recommendList.length === 0) {
            loadRecommend();
        }

        await loadTodo();
        pollLogs();
        // 經驗庫面板看不到時不必輪詢，切到該分頁或展開面板時會立即抓一次。
        if (isExpsPanelVisible()) loadExps();
        checkLLMStatus();
    }, 2000);
}

function syncKnownTaskStatuses(tasks) {
    knownTaskStatuses = new Map(tasks.map(task => [task.id, task.status]));
}

function buildTaskCompletionMessage(task) {
    const actionLabel = getActionLabel(task.action || 'install');
    if (task.status === 'success') {
        const completionText = actionLabel === t('actions.uninstall')
            ? t('task.uninstallCompleted', { title: task.title })
            : t('task.installCompleted', { title: task.title });
        return `✅${completionText}`;
    }
    if (task.status === 'skipped') {
        return actionLabel === t('actions.uninstall')
            ? t('task.uninstallSkipped', { title: task.title })
            : t('task.installSkipped', { title: task.title });
    }
    if (task.status === 'failed') {
        return `❌${t('task.executionFailed', { title: task.title })}`;
    }
    return '';
}

function announceTaskStatusChanges(previousTasks, nextTasks) {
    if (!Array.isArray(nextTasks) || nextTasks.length === 0) return;

    // 首次載入只建立狀態，不補歷史訊息
    if (!Array.isArray(previousTasks) || previousTasks.length === 0 && knownTaskStatuses.size === 0) {
        return;
    }

    nextTasks.forEach(task => {
        const previousStatus = knownTaskStatuses.get(task.id);
        if (!previousStatus || previousStatus === task.status) return;

        if (!['success', 'failed', 'skipped'].includes(task.status)) return;
        if (!['pending', 'running'].includes(previousStatus)) return;

        const message = buildTaskCompletionMessage(task);
        if (message) {
            appendChatBubble('ai', message);
        }

        if (task.skillId) {
            refreshSidebarDataSoon();
        }
    });
}

let logPollInFlight = false;
async function pollLogs() {
    // 上一輪還沒回來就跳過；兩次相同 since 的回應會把同一段 log 重複貼上。
    if (logPollInFlight) return;
    logPollInFlight = true;
    try {
        // 只取尚未收到的部分；伺服器以 total 回報絕對筆數，重啟或截斷後會標記 reset。
        const data = await api(`/api/logs?since=${currentLogIndex}`);
        if (!data.success || !Array.isArray(data.logs)) return;
        // 後端重啟後游標可能超過新緩衝的筆數；先清空舊面板再貼上伺服器現有內容。
        if (data.reset && logEntries && data.logs.length) logEntries.innerHTML = '';
        data.logs.forEach(addLogEntry);
        currentLogIndex = Number.isFinite(data.total) ? data.total : currentLogIndex + data.logs.length;
    } finally {
        logPollInFlight = false;
    }
}

// ════════════════════════════════════════════════════════
//  LLM STATUS
// ════════════════════════════════════════════════════════
// --- Auto-Bootstrap Helpers ---
async function bootstrapOllama() {
    if (window._ollamaBootstrapping) return;
    window._ollamaBootstrapping = true;

    const recOllama = recommendList.find(r => r.id === 'rec_install_ollama');
    if (!recOllama) return;

    // 檢查是否已經在清單中
    let task = todoList.find(t => t.skillId === 'rec_install_ollama');
    if (!task && !todoList.some(t => t.skillId === 'rec_install_ollama')) {
        addUILog('🔴 ' + t('ollama.notDetected'), 'warn');
        const res = await api('/api/todo', {
            method: 'POST',
            body: { title: recOllama.title, description: recOllama.description, category: recOllama.category, skillId: recOllama.id }
        });
        if (res.success) {
            applyTodoListSnapshot(res.todoList);
            task = res.task || res.todoList?.find(t => t.skillId === 'rec_install_ollama');
        }
    }

    if (task && task.status === 'pending') {
        const isRunning = todoList.some(t => t.status === 'running');
        if (!isRunning) {
            appendChatBubble('ai', '🔴 ' + t('ollama.installing'));
            addUILog('▶ ' + t('task.autoExecute', { title: task.title }), 'info');
            executeTask(task.id);
        }
    }
    window._ollamaBootstrapping = false;
}

async function bootstrapModel() {
    if (window._modelBootstrapping) return;
    window._modelBootstrapping = true;

    const recModel = recommendList.find(r => r.id === 'rec_pull_llm_model');
    if (!recModel) return;

    let task = todoList.find(t => t.skillId === 'rec_pull_llm_model');
    if (!task && !todoList.some(t => t.skillId === 'rec_pull_llm_model')) {
        addUILog('🟡 ' + t('ollama.ready'), 'info');
        const res = await api('/api/todo', {
            method: 'POST',
            body: { title: recModel.title, description: recModel.description, category: recModel.category, skillId: recModel.id }
        });
        if (res.success) {
            applyTodoListSnapshot(res.todoList);
            task = res.task || res.todoList?.find(t => t.skillId === 'rec_pull_llm_model');
        }
    }

    if (task && task.status === 'pending') {
        const isRunning = todoList.some(t => t.status === 'running');
        if (!isRunning) {
            appendChatBubble('ai', '🟡 ' + t('ollama.downloading'));
            addUILog('▶ ' + t('task.autoExecute', { title: task.title }), 'info');
            executeTask(task.id);
        }
    }
    window._modelBootstrapping = false;
}

async function checkLLMStatus() {
    const requestSeq = ++llmStatusRequestSeq;
    try {
        const data = await api('/api/llm/status');
        // 輪詢不等待前一輪；只有最新啟動者可套用狀態與副作用。
        if (requestSeq !== llmStatusRequestSeq) return;
        // 每 2 秒輪詢；狀態未變就不重寫狀態列、徽章與側邊欄安裝徽章。
        const signature = JSON.stringify(data);
        if (signature !== lastLLMStatusSignature) {
            lastLLMStatusSignature = signature;
            updateLLMIndicator(data);
        }

        // 如果推薦清單還沒載入，就先不進行自動腳本，避免抓不到 Skill 資訊
        if (!recommendList || recommendList.length === 0) return;

        // 防止重複觸發：檢查是否有任務正在執行
        const isRunning = todoList.some(t => t.status === 'running');
        if (isRunning) return;

        if (!data.available) {
            // Case 1: Ollama 未安裝或未啟動 -> 只有在真的沒有時才 bootstrap
            // await bootstrapOllama(); // [2026.03.17] 暫時停用自動偵測安裝，避免干擾其他 Provider
        } else if (!data.modelReady) {
            // Case 2: Ollama 好了，但模型沒好
            // await bootstrapModel(); // [2026.03.17] 暫時停用自動模型下載
        } else {
            // Case 3: 全都好了 → 顯示初始訊息和徽章
            if (!window._llmWelcomed) {
                // 顯示初始訊息（根據語系）
                const welcomeMsg = currentLocale === 'en-US'
                    ? 'Hello! I\'m your Visual Agent. You can type, speak, or draw to tell me what software you need to install or what system settings to adjust.'
                    : '你好！我是你的 Visual Agent，可以輸入文字、用嘴巴說，或是畫圖，來告訴我你需要安裝什麼軟體，或是調整系統設定喔！';
                appendChatBubble('ai', welcomeMsg);
                const versionStr = data.version ? ` (v${data.version})` : '';
                const readyMsg = currentLocale === 'en-US'
                    ? `🧠 AI Engine Ready! ${data.provider || 'Ollama'}${versionStr} model ${data.modelName || 'default'} loaded. You can start chatting in English.`
                    : `🧠 AI 引擎就緒！${data.provider || 'Ollama'}${versionStr} 模型 ${data.modelName || '預設'} 已載入，可以直接用中文告訴我你需要什麼。`;
                appendChatBubble('ai', readyMsg);
                const logMsg = currentLocale === 'en-US'
                    ? `🧠 AI Engine Ready${versionStr}: ${data.modelName || 'loaded'}`
                    : `🧠 AI 引擎就緒${versionStr}：${data.modelName || '已載入'}`;
                addUILog(logMsg, 'success');
                window._llmWelcomed = true;
            }

            // [優化] 若已經就緒，主動移除 list 中還在 pending 的 bootstrap 任務
            const bootstrapTasks = todoList.filter(t => t.status === 'pending' && (t.skillId === 'rec_install_ollama' || t.skillId === 'rec_pull_llm_model'));
            for (const t of bootstrapTasks) {
                deleteTask(t.id);
            }
        }
    } catch (e) {
        if (requestSeq !== llmStatusRequestSeq) return;
        console.error('[LLM Check Fail]', e);
        // 失敗時狀態列已被改成未就緒，清掉簽章讓下一次成功回應重新套用。
        lastLLMStatusSignature = '';
        updateLLMIndicator({ available: false, modelReady: false });
    }
}


function updateLLMIndicator(status) {
    if (!llmDot || !llmLabel) return;

    window._installedStatus = window._installedStatus || {};
    let shouldRender = false;

    if (window._installedStatus['rec_install_ollama'] !== status.available) {
        window._installedStatus['rec_install_ollama'] = status.available;
        shouldRender = true;
    }
    if (window._installedStatus['rec_pull_llm_model'] !== status.modelReady) {
        window._installedStatus['rec_pull_llm_model'] = status.modelReady;
        shouldRender = true;
    }

    // 更新模型徽章
    const chatModelBadge = document.getElementById('chatModelBadge');
    if (chatModelBadge) {
        chatModelBadge.style.display = status.modelReady ? 'inline-block' : 'none';
        if (status.modelReady && status.modelName) {
            chatModelBadge.textContent = status.modelName;
            chatModelBadge.title = currentLocale === 'en-US' ? `Current model: ${status.modelName} (Click to switch)` : `當前模型: ${status.modelName} (點擊切換)`;
        }
    }

    if (status.available && status.modelReady) {
        llmDot.style.cssText = 'background:#4ec9b0;box-shadow:0 0 6px rgba(78,201,176,0.7)';
    } else if (status.available) {
        llmDot.style.cssText = 'background:#dcdcaa;box-shadow:0 0 6px rgba(220,220,170,0.6)';
    } else {
        llmDot.style.cssText = 'background:#f44747;box-shadow:0 0 6px rgba(244,71,71,0.5)';
    }
    updateLLMStatusText(status);

    if (shouldRender) {
        renderSidebarTab();
    }
}

// ── Model Selection Logic ──────────────────────────────
async function toggleModelMenu() {
    let menu = document.querySelector('.model-menu');
    if (menu) {
        menu.remove();
        return;
    }

    const data = await api('/api/llm/models');
    if (!data.success) return;

    menu = document.createElement('div');
    menu.className = 'model-menu';

    // Search Box
    const searchWrapper = document.createElement('div');
    searchWrapper.className = 'model-menu-search';
    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.placeholder = '搜尋模型...';
    searchInput.autocomplete = 'off';
    searchWrapper.appendChild(searchInput);
    menu.appendChild(searchWrapper);

    const listContainer = document.createElement('div');
    listContainer.className = 'model-menu-list';
    menu.appendChild(listContainer);

    const renderMenuContent = (filter = '') => {
        listContainer.innerHTML = '';
        const filtered = data.models.filter(m => m.name.toLowerCase().includes(filter.toLowerCase()));

        if (filtered.length === 0) {
            const noRes = document.createElement('div');
            noRes.style.cssText = 'padding:12px; font-size:11px; color:var(--text-muted); text-align:center;';
            noRes.textContent = t('models.noResult');
            listContainer.appendChild(noRes);
            return;
        }

        filtered.forEach(m => {
            const item = document.createElement('div');
            item.className = `model-menu-item ${m.name === data.currentModel ? 'active' : ''}`;
            const name = document.createElement('span');
            name.textContent = m.name;
            const size = document.createElement('span');
            size.style.cssText = 'font-size:9px;opacity:0.6';
            size.textContent = `${(m.size / 1024 / 1024 / 1024).toFixed(1)}GB`;
            item.append(name, ' ', size);
            item.onclick = async () => {
                const res = await api('/api/llm/model', { method: 'POST', body: { modelName: m.name } });
                if (res.success) {
                    addUILog(`🧠 ${t('llm.modelSwitched', { modelName: m.name })}`, 'success');
                    appendChatBubble('ai', `🧠 ${t('llm.modelSwitchedChat', { modelName: m.name })}`);
                    checkLLMStatus();
                } else {
                    addUILog(`❌ ${t('llm.modelSwitchFailed', { error: res.error || 'Unknown error' })}`, 'error');
                }
                menu.remove();
            };
            listContainer.appendChild(item);
        });
    };

    renderMenuContent();

    searchInput.onclick = (e) => e.stopPropagation();
    searchInput.oninput = (e) => renderMenuContent(e.target.value);

    document.querySelector('.chat-history').appendChild(menu);
    // Focus search input on open
    setTimeout(() => searchInput.focus(), 50);

    // Click outside to close
    setTimeout(() => {
        const closer = (e) => {
            if (!menu.contains(e.target) && e.target.id !== 'chatModelBadge') {
                menu.remove();
                document.removeEventListener('click', closer);
            }
        };
        document.addEventListener('click', closer);
    }, 0);
}

// ════════════════════════════════════════════════════════
//  RENDER 📋 RECOMMEND LIST (sidebar)
// ════════════════════════════════════════════════════════
function localizeCategory(category) {
    return t(`categories.${category}`) || category || t('sidebar.otherCategory');
}

function localizeRiskLevel(riskLevel) {
    return t(`risks.${riskLevel}`) || riskLevel || t('sidebar.unknownRisk');
}

function localizeStatus(status) {
    return t(`statuses.${status}`) || status;
}

function getLocalizedItem(item) {
    const preset = getLocalePack().sopUi?.[item?.id] || getLocalePack().sopUi?.[item?.skillId] || {};
    return {
        ...item,
        title: preset.title || item?.title || item?.name || item?.id || t('task.unnamedItem'),
        name: preset.title || item?.name || item?.title || item?.id || t('task.unnamedItem'),
        description: preset.description || item?.description || '',
        category: preset.category || localizeCategory(item?.category),
        riskLevel: localizeRiskLevel(item?.riskLevel),
    };
}

function renderRecommendList() {
    recommendListContainer.innerHTML = '';
    if (!recommendList.length) {
        recommendListContainer.innerHTML = `<div style="padding:16px;color:var(--text-muted);font-size:11px;">${t('sidebar.recommendLoading')}</div>`;
        return;
    }

    const localizedList = recommendList.map(getLocalizedItem);
    const filtered = localizedList.filter((item) => {
        if (!recSearchQuery) return true;
        const searchStr = `${item.title} ${item.description} ${item.category}`.toLowerCase();
        return searchStr.includes(recSearchQuery);
    });

    recCount.textContent = filtered.length;
    if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.style.cssText = 'padding:16px;color:var(--text-muted);font-size:11px;text-align:center;';
        empty.textContent = t('sidebar.recommendEmpty');
        recommendListContainer.appendChild(empty);
        return;
    }

    const getInstalledState = (item) => {
        if (window._installedStatus && Object.prototype.hasOwnProperty.call(window._installedStatus, item.id)) {
            return Boolean(window._installedStatus[item.id]);
        }
        return Boolean(item.installed);
    };

    const pending = filtered.filter((item) => !getInstalledState(item));
    const installed = filtered.filter((item) => getInstalledState(item));
    const pendingGroups = {};

    pending.forEach((item) => {
        const cat = item.category || t('sidebar.otherCategory');
        if (!pendingGroups[cat]) pendingGroups[cat] = [];
        pendingGroups[cat].push(item);
    });

    Object.entries(pendingGroups).forEach(([cat, items]) => {
        const header = document.createElement('div');
        header.className = 'sidebar-section-header';
        header.style.cssText = 'padding:12px 10px 6px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:var(--text-muted);';
        header.textContent = cat;
        recommendListContainer.appendChild(header);

        items.forEach((item) => {
            recommendListContainer.appendChild(createRecommendCard({ ...item, installed: false }));
        });
    });

    if (installed.length > 0) {
        const header = document.createElement('div');
        header.className = 'sidebar-section-header';
        header.style.cssText = 'padding:20px 10px 8px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:var(--accent-green);opacity:0.8;';
        header.textContent = t('sidebar.installedHeader');
        recommendListContainer.appendChild(header);

        installed.forEach((item) => {
            recommendListContainer.appendChild(createRecommendCard({ ...item, installed: true }));
        });
    }
}

// action 只有 install / uninstall，決定 executor 跑哪個階段；但備份、還原、停用型 SOP
// 的 Install 階段並不是安裝，標題開頭不是安裝類動詞時，顯示上改用中性的「執行」。
function getDisplayAction(title, action) {
    if (action === 'uninstall') return 'uninstall';
    const subject = String(title || '').replace(/^[^\p{L}\p{N}]+/u, '');
    if (/^(?:安裝|下載)/u.test(subject)) return 'install';
    if (/^(?:Install|Download)\s/i.test(subject)) return 'install';
    return 'run';
}

function getActionLabel(action) {
    if (action === 'uninstall') return t('actions.uninstall');
    if (action === 'run') return t('actions.run');
    return t('actions.install');
}

function getActionTitle(title, action) {
    if (!title) return t('task.unnamedItem');
    const normalizedAction = getDisplayAction(title, action);
    if (normalizedAction === 'run') return title;

    // 提取主體：移掉開頭的表情符號與常見動詞
    let subject = String(title)
        .replace(/^[^\p{L}\p{N}]+/u, '') // 移掉開頭符號/表情
        .replace(/^(安裝|下載|建立|解除安裝|移除|清理|優化|檢測|設定)\s*/gi, '') // 中文動詞
        .replace(/^(Install|Download|Create|Uninstall|Remove|Setup|Set up|Set|Get|Pull|Check|Add|Add-AppxPackage)\s+/gi, '') // 英文動詞
        .trim();

    // 如果主體為空（例如標題本來就只有一個動詞），就退回到原始標題
    if (!subject) return title;

    return t(`actions.${normalizedAction}Title`, { title: subject });
}

function createRecommendCard(item) {
    const localized = getLocalizedItem(item);
    const isInstalled = Boolean(localized.installed);
    const action = isInstalled && localized.supportsUninstall ? 'uninstall' : 'install';
    const displayAction = getDisplayAction(localized.title, action);
    const actionLabel = getActionLabel(displayAction);
    const isActionable = Boolean(localized.skillId) && (!isInstalled || localized.supportsUninstall);
    const card = document.createElement('div');
    card.className = `recommend-card ${isInstalled && !localized.supportsUninstall ? 'installed' : ''}`;
    if (isInstalled && !localized.supportsUninstall) card.style.opacity = '0.5';

    card.innerHTML = `
        <div class="recommend-card-top">
          <div class="recommend-title">
              ${escapeHtml(getActionTitle(localized.title, action))}
              ${isInstalled
            ? `<span style="font-size:10px; color:${localized.supportsUninstall ? '#f59e0b' : '#4ec9b0'}; margin-left:6px; font-weight:normal;">${escapeHtml(localized.supportsUninstall ? t('sidebar.uninstallBadge') : t('sidebar.readyBadge'))}</span>`
            : ''}
          </div>
          ${isActionable ? `
              <div class="recommend-btn-group">
                <button class="btn-add-todo" title="${escapeHtml(displayAction === 'run' ? t('task.addRunTask') : t('task.addActionTask', { action: actionLabel }))}">＋</button>
                <button class="btn-run-now" title="${escapeHtml(t('task.runActionNow', { action: actionLabel }))}">▶</button>
              </div>
          ` : ''}
        </div>
        <div class="recommend-desc">${escapeHtml(localized.description || '')}</div>
        <div class="recommend-meta">
          <span class="recommend-category">${escapeHtml(localized.category || '')}</span>
          ${isActionable ? `<span class="recommend-skill-badge">${escapeHtml(t('sidebar.actionable', { action: actionLabel }))}</span>` : ''}
        </div>
    `;

    if (isActionable) {
        card.querySelector('.btn-add-todo')?.addEventListener('click', async (e) => {
            e.stopPropagation();
            const btn = e.currentTarget;
            btn.disabled = true;
            try { await addRecommendToTodo({ ...localized, recommendedAction: action }); } finally { btn.disabled = false; }
        });
        card.querySelector('.btn-run-now')?.addEventListener('click', async (e) => {
            e.stopPropagation();
            const btn = e.currentTarget;
            btn.disabled = true;
            try { await addAndExecuteRecommend({ ...localized, recommendedAction: action }); } finally { btn.disabled = false; }
        });
    }
    return card;
}

function renderSidebarTab() {
    renderRecommendList();
    renderSopList();
    renderSkillList();
    syncSidebarTabUI();
}

function syncSidebarTabUI() {
    $$('.sidebar-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.sidebarTab === activeSidebarTab);
    });
    recommendListContainer?.classList.toggle('active', activeSidebarTab === 'recommend');
    sopListContainer?.classList.toggle('active', activeSidebarTab === 'sops');
    skillListContainer?.classList.toggle('active', activeSidebarTab === 'skills');
    if (recSearchInput) {
        recSearchInput.placeholder = activeSidebarTab === 'recommend'
            ? t('sidebar.recommendPlaceholder')
            : activeSidebarTab === 'skills'
                ? t('sidebar.skillPlaceholder')
                : t('sidebar.sopPlaceholder');
    }
}

function renderSopList() {
    if (!sopListContainer) return;
    sopListContainer.innerHTML = '';
    if (sopCount) sopCount.textContent = String(sopsList.length);

    if (!sopsList.length) {
        sopListContainer.innerHTML = `<div class="sidebar-empty">${t('sidebar.sopLoading')}</div>`;
        return;
    }

    const localizedSops = sopsList.map(getLocalizedItem);
    const filtered = localizedSops.filter((sop) => {
        if (!recSearchQuery) return true;
        const searchStr = `${sop.name || ''} ${sop.id || ''} ${sop.category || ''}`.toLowerCase();
        return searchStr.includes(recSearchQuery);
    });

    if (sopCount) sopCount.textContent = String(filtered.length);

    if (!filtered.length) {
        sopListContainer.appendChild(createSidebarEmptyState(t('sidebar.sopEmpty')));
        return;
    }

    const groups = {};
    filtered.forEach((sop) => {
        const cat = sop.category || t('sidebar.otherCategory');
        if (!groups[cat]) groups[cat] = [];
        groups[cat].push(sop);
    });

    Object.entries(groups).forEach(([cat, items]) => {
        sopListContainer.appendChild(createSidebarSectionHeader(cat));
        items.forEach((sop) => {
            sopListContainer.appendChild(createSopCard(sop));
        });
    });
}

function createSidebarSectionHeader(title, accented = false) {
    const header = document.createElement('div');
    header.className = `sidebar-section-header${accented ? ' accented' : ''}`;
    header.textContent = accented ? `-- ${title} --` : title;
    return header;
}

function createSidebarEmptyState(text) {
    const empty = document.createElement('div');
    empty.className = 'sidebar-empty';
    empty.textContent = text;
    return empty;
}

function createSopCard(sop) {
    const card = document.createElement('div');
    card.className = 'recommend-card sop-card';
    const requiresAdmin = /administrator|admin|uac/i.test(sop?.prerequisites?.permissions || '');
    const riskLabel = sop.riskLevel || t('sidebar.unknownRisk');
    const action = sop.installed && sop.supportsUninstall ? 'uninstall' : 'install';
    const displayAction = getDisplayAction(sop.name || sop.id, action);
    const actionLabel = getActionLabel(displayAction);
    const isActionable = !sop.installed || sop.supportsUninstall;

    card.innerHTML = `
        <div class="recommend-card-top">
          <div class="recommend-title">${escapeHtml(getActionTitle(sop.name || sop.id, action))}${sop.installed ? `<span style="font-size:10px; color:${sop.supportsUninstall ? '#f59e0b' : '#4ec9b0'}; margin-left:6px; font-weight:normal;">${escapeHtml(sop.supportsUninstall ? t('sidebar.uninstallBadge') : t('sidebar.readyBadge'))}</span>` : ''}</div>
          ${isActionable ? `<div class="recommend-btn-group sop-btn-group">
            <button class="btn-add-todo" title="${escapeHtml(displayAction === 'run' ? t('task.addRunTask') : t('task.addActionTask', { action: actionLabel }))}">＋</button>
            <button class="btn-run-now" title="${escapeHtml(t('task.runActionNow', { action: actionLabel }))}">▶</button>
          </div>` : ''}
        </div>
        <div class="recommend-desc sop-id">${escapeHtml(sop.id || '')}</div>
        <div class="recommend-meta">
          <span class="recommend-category">${escapeHtml(sop.category || t('sidebar.otherCategory'))}</span>
          <span class="recommend-skill-badge">${escapeHtml(requiresAdmin ? 'UAC / Admin' : t('sidebar.normalPermission'))}</span>
          <span class="recommend-skill-badge">${escapeHtml(t('sidebar.risk', { value: riskLabel }))}</span>
          ${isActionable ? `<span class="recommend-skill-badge">${escapeHtml(t('sidebar.actionableShort', { action: actionLabel }))}</span>` : ''}
        </div>
    `;

    if (isActionable) {
        card.querySelector('.btn-add-todo')?.addEventListener('click', async (e) => {
            e.stopPropagation();
            const btn = e.currentTarget;
            btn.disabled = true;
            try { await addSopToTodo({ ...sop, recommendedAction: action }); } finally { btn.disabled = false; }
        });
        card.querySelector('.btn-run-now')?.addEventListener('click', async (e) => {
            e.stopPropagation();
            const btn = e.currentTarget;
            btn.disabled = true;
            try { await addAndExecuteSop({ ...sop, recommendedAction: action }); } finally { btn.disabled = false; }
        });
    }
    return card;
}

function renderSkillList() {
    if (!skillListContainer) return;
    skillListContainer.innerHTML = '';
    if (skillCount) skillCount.textContent = String(skillsList.length);

    if (!skillsList.length) {
        skillListContainer.innerHTML = `<div class="sidebar-empty">${t('sidebar.skillLoading')}</div>`;
        return;
    }

    const filtered = skillsList.filter((skill) => {
        if (!recSearchQuery) return true;
        const searchStr = `${skill.name || ''} ${skill.slug || ''} ${skill.description || ''} ${skill.tags || ''} ${localizeCategory(skill.category)}`.toLowerCase();
        return searchStr.includes(recSearchQuery);
    });

    if (skillCount) skillCount.textContent = String(filtered.length);
    if (!filtered.length) {
        skillListContainer.appendChild(createSidebarEmptyState(t('sidebar.skillEmpty')));
        return;
    }

    // Split into two top-level source groups
    const visualAgentSkills = filtered.filter(s => !s.source || s.source === 'visual-agent');
    const hermesSkills = filtered.filter(s => s.source === 'hermes-agent');

    // ── Visual Agent group ──────────────────────────────────────────────
    if (visualAgentSkills.length) {
        const visualAgentHeader = document.createElement('div');
        visualAgentHeader.className = 'skill-source-header';
        visualAgentHeader.innerHTML = `<span class="skill-source-icon"><svg viewBox="0 0 64 64" width="20" height="20" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="4" width="56" height="56" rx="14" fill="#34d399"/><rect x="11" y="13" width="42" height="38" rx="5" fill="#0a0f0d"/><g fill="none" stroke="#eafff5" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M19 24 L24 41 L29 24"/><path d="M35 41 L40 24 L45 41"/><path d="M37.5 33 L42.5 33"/></g></svg></span><span>Visual Agent</span><span class="skill-source-count">${visualAgentSkills.length}</span>`;
        skillListContainer.appendChild(visualAgentHeader);

        const visualAgentGroups = {};
        visualAgentSkills.forEach((skill) => {
            const cat = skill.category || t('sidebar.otherCategory');
            if (!visualAgentGroups[cat]) visualAgentGroups[cat] = [];
            visualAgentGroups[cat].push(skill);
        });
        Object.entries(visualAgentGroups).forEach(([cat, items]) => {
            skillListContainer.appendChild(createSidebarSectionHeader(localizeCategory(cat)));
            items.forEach((skill) => skillListContainer.appendChild(createSkillCard(skill)));
        });
    }

    // ── From Hermes Agent group ───────────────────────────────────────
    if (hermesSkills.length) {
        const hermesHeader = document.createElement('div');
        hermesHeader.className = 'skill-source-header skill-source-header--hermes';
        hermesHeader.innerHTML = `<span class="skill-source-icon">⚗️</span><span>${escapeHtml(t('sidebar.skillSourceHermes'))}</span><span class="skill-source-count">${hermesSkills.length}</span>`;
        skillListContainer.appendChild(hermesHeader);

        const hermesGroups = {};
        hermesSkills.forEach((skill) => {
            const cat = skill.category || t('sidebar.otherCategory');
            if (!hermesGroups[cat]) hermesGroups[cat] = [];
            hermesGroups[cat].push(skill);
        });
        Object.entries(hermesGroups).forEach(([cat, items]) => {
            skillListContainer.appendChild(createSidebarSectionHeader(localizeCategory(cat)));
            items.forEach((skill) => skillListContainer.appendChild(createSkillCard(skill)));
        });
    }
}

function createSkillCard(skill) {
    const card = document.createElement('div');
    card.className = 'recommend-card skill-card';
    const tags = Array.isArray(skill.tags) ? skill.tags.slice(0, 4).join(', ') : (skill.tags || '');
    const isHermes = skill.source === 'hermes-agent';
    const sourceBadge = isHermes
        ? `<span class="skill-source-badge" title="${escapeHtml(t('sidebar.skillHermesBadgeTitle'))}">⚗️ Hermes</span>`
        : '';
    card.innerHTML = `
        <div class="recommend-card-top">
          <div class="recommend-title">${escapeHtml(skill.name || skill.slug || t('task.unnamedItem'))}</div>
          ${sourceBadge}
        </div>
        <div class="recommend-desc">${escapeHtml(skill.description || '')}</div>
        <div class="recommend-meta">
          <span class="recommend-category">${escapeHtml(skill.slug || '')}</span>
          ${tags ? `<span class="recommend-skill-badge">${escapeHtml(tags)}</span>` : ''}
        </div>
    `;
    return card;
}

function setLocaleText(id, text) {
    const element = document.getElementById(id);
    if (element) element.textContent = text;
}

function setLocaleTitle(id, text) {
    const element = document.getElementById(id);
    if (element) element.title = text;
}

function setLocalePlaceholder(id, text) {
    const element = document.getElementById(id);
    if (element) element.placeholder = text;
}

function setLocaleElementText(element, text) {
    if (element) element.textContent = text;
}

function applyLocaleTexts(entries) {
    Object.entries(entries).forEach(([id, text]) => setLocaleText(id, text));
}

function applyLocaleTitles(entries) {
    Object.entries(entries).forEach(([id, text]) => setLocaleTitle(id, text));
}

function applyLocalePlaceholders(entries) {
    Object.entries(entries).forEach(([id, text]) => setLocalePlaceholder(id, text));
}

function applyLocaleToShell() {
    document.documentElement.lang = currentLocale;
    if (btnLang) {
        btnLang.textContent = t('localeLabel');
        btnLang.title = t('footer.switchTo');
    }
    const splashText = document.getElementById('splashText');
    if (splashText && !document.getElementById('splashOverlay')?.classList.contains('hidden')) {
        splashText.textContent = localStorage.getItem('visual_agent_has_run') ? t('splash.starting') : t('splash.firstRun');
    }
    applyLocaleTexts({
        menuFileText: t('titlebar.file'),
        menuView: t('titlebar.view'),
        menuHelp: t('titlebar.help'),
        menuRefreshText: t('titlebar.refresh'),
        menuExitText: t('titlebar.exit'),
        importTasksText: t('footer.importTasks'),
        exportTasksText: t('footer.exportTasks'),
    });
    const llmTitle = document.getElementById('llmStatus');
    if (llmTitle) llmTitle.title = t('titlebar.aiSettings');
    if (btnToggleSidebar) btnToggleSidebar.title = t('titlebar.toggleSidebar');
    if (btnTogglePanel) btnTogglePanel.title = t('titlebar.toggleLog');
    if (btnToggleChat) btnToggleChat.title = t('titlebar.toggleChat');

    document.title = currentLocale === 'en-US' ? 'Visual Agent - System Butler' : 'Visual Agent - 系統管家';
    const appTitle = document.getElementById('appTitle');
    if (appTitle) appTitle.textContent = document.title;
}

function applyLocaleToWorkspace() {
    setLocaleElementText(document.querySelector('.sidebar-tab[data-sidebar-tab="recommend"] span'), t('tabs.recommend'));
    setLocaleElementText(document.querySelector('.sidebar-tab[data-sidebar-tab="sops"] span'), t('tabs.sops'));
    setLocaleElementText(document.querySelector('.sidebar-tab[data-sidebar-tab="skills"] span'), t('tabs.skills'));

    const tabHardware = document.querySelector('#tab-hardware .tab-title');
    const tabBrowser = document.querySelector('#tab-browser .tab-title');
    const tabTodo = document.querySelector('#tab-todolist .tab-title');
    setLocaleElementText(tabHardware, t('tabs.hardware'));
    setLocaleElementText(tabBrowser, t('tabs.browser'));
    setLocaleElementText(tabTodo, t('tabs.todolist'));
    setLocaleElementText(document.querySelector('[data-bottom-tab="logs"]'), t('tabs.logs'));
    setLocaleElementText(document.querySelector('[data-bottom-tab="exps"]'), t('tabs.exps'));

    applyLocaleTexts({
        'hw-title': t('hardware.title'),
        'hw-subtitle': t('hardware.subtitle'),
        'hw-label-cpu': t('hardware.cpu'),
        'hw-label-gpu': t('hardware.gpu'),
        'hw-label-ram': t('hardware.ram'),
        'hw-label-disk': t('hardware.disk'),
        'chalk-kicker': t('chalkboardWelcome.kicker'),
        'chalk-title': t('chalkboardWelcome.hintTitle'),
        'chalk-desc': t('chalkboardWelcome.hintBody'),
        'todo-empty-title': t('todo.emptyTitle'),
        'todo-empty-hint': t('todo.emptyHint'),
    });

    const hwCpuModel = document.getElementById('hw-cpu-model');
    const hwGpuName = document.getElementById('hw-gpu-name');
    const hwDiskName = document.getElementById('hw-disk-name');
    if (hwCpuModel && (hwCpuModel.textContent === '偵測中...' || hwCpuModel.textContent === 'Detecting...')) {
        hwCpuModel.textContent = t('hardware.detecting');
    }
    if (hwGpuName && (hwGpuName.textContent === '偵測中...' || hwGpuName.textContent === 'Detecting...')) {
        hwGpuName.textContent = t('hardware.detecting');
    }
    if (hwDiskName && (hwDiskName.textContent === '掃描中...' || hwDiskName.textContent === 'Scanning...')) {
        hwDiskName.textContent = t('hardware.scanning');
    }
}

function applyLocaleToChat() {
    setLocaleElementText(document.querySelector('.chat-mode-tab[data-chat-mode="remote"]'), t('remote.remoteTab'));
    if (chatModelBadge) {
        if (!chatModelBadge.textContent || chatModelBadge.textContent === 'AI 模型' || chatModelBadge.textContent === 'AI Model') {
            chatModelBadge.textContent = t('chat.modelBadge');
        }
        chatModelBadge.title = t('chat.switchModel');
    }
    if (btnMic) btnMic.title = t('chat.mic');
    if (btnChalkAttach) btnChalkAttach.title = t('chat.attachChalkboard');
    if (btnNewLocalSession) btnNewLocalSession.title = t('chat.localSessionNew');
    if (btnRemoteAttachFile) btnRemoteAttachFile.title = t('remote.attachFile');
    if (btnClearChat) btnClearChat.title = t('chat.clear');
    if (btnDisconnectRemote) btnDisconnectRemote.title = t('remote.disconnect');
    if (remoteSessionStatus) remoteSessionStatus.textContent = getRemoteStatusText(getActiveRemoteSession());
    if (remoteHostInput) remoteHostInput.placeholder = t('remote.hostPlaceholder');
    if (remoteAgentNameInput) remoteAgentNameInput.placeholder = t('remote.agentPlaceholder');
    if (remoteUserNameInput) remoteUserNameInput.placeholder = t('remote.userPlaceholder');
    if (btnRemoteConnect) btnRemoteConnect.textContent = getRemoteConnectButtonText(getActiveRemoteSession());
    if (btnSaveRemoteProfile) btnSaveRemoteProfile.textContent = t('remote.saveProfile');
    if (btnShareScreen) btnShareScreen.textContent = t('remote.shareScreen');
    updateRemoteToolbarToggle();
    if (remoteChatHint) remoteChatHint.textContent = buildRemoteHintText(getActiveRemoteSession());
    if (remoteSendMode?.options?.[0]) remoteSendMode.options[0].text = t('remote.modeUser');
    if (remoteSendMode?.options?.[1]) remoteSendMode.options[1].text = t('remote.modeLocalAi');
    if (remoteRequestTitle) remoteRequestTitle.textContent = t('remote.requestTitle');
    if (remoteRequestSummary) remoteRequestSummary.textContent = t('remote.requestSummary');
    if (btnAcceptRemoteRequest) btnAcceptRemoteRequest.textContent = t('remote.accept');
    if (btnRejectRemoteRequest) btnRejectRemoteRequest.textContent = t('remote.reject');

    if (chatInput) chatInput.placeholder = t('chat.placeholder');
    if (btnSend) btnSend.title = t('chat.send');
    const inputHint = document.querySelector('.input-hint');
    if (inputHint) inputHint.textContent = t('chat.hint');
    switchChatMode(activeChatMode);
}

function applyLocaleToPanels() {
    if (expSearchInput) expSearchInput.placeholder = t('exps.searchPlaceholder');
    if (btnExpsExport) {
        btnExpsExport.textContent = t('exps.exportButton');
        btnExpsExport.title = t('exps.exportTooltip');
    }
    applyLocaleTexts({
        logEmptyMessage: t('tabs.emptyMessage'),
        expsEmptyMessage: t('exps.emptyMessage'),
    });
}

function applyLocaleToSettings() {
    setLocaleElementText(document.querySelector('.provider-modal .modal-header h3'), t('settings.title'));

    const labels = document.querySelectorAll('.provider-modal .form-group label');
    if (labels.length > 0) {
        labels.forEach((label) => {
            const text = label.firstChild?.textContent?.trim();
            if (text === 'AI Provider') label.firstChild.textContent = t('settings.provider');
            if (text === '連線網址 (Base URL)' || text === 'Base URL') label.firstChild.textContent = t('settings.baseUrl');
            if (text === '認證方式' || text === 'Authentication') label.firstChild.textContent = t('settings.authType');
            if (text === 'API Key') label.firstChild.textContent = t('settings.apiKey');
            if (text === 'Token URL') label.firstChild.textContent = t('settings.tokenUrl');
            if (text === 'Client ID') label.firstChild.textContent = t('settings.clientId');
            if (text === 'Client Secret') label.firstChild.textContent = t('settings.clientSecret');
            if (text === 'Scope') label.firstChild.textContent = t('settings.scope');
            if (text === 'Audience / Resource (選填)' || text === 'Audience / Resource (Optional)') {
                label.firstChild.textContent = t('settings.audience') + (currentLocale === 'zh-TW' ? ' (選填)' : ' (Optional)');
            }
            if (text === 'Vision 多模態模型' || text === 'Vision Model') label.firstChild.textContent = t('settings.visionModel');
        });
    }

    setLocaleElementText(document.querySelector('label[style*="display:flex"] span'), t('settings.modelName'));
    if (btnRefreshModels) btnRefreshModels.textContent = t('settings.refresh');
    applyLocalePlaceholders({
        settingBaseUrl: t('settings.baseUrlPlaceholder'),
        settingApiKey2: t('settings.apiKeyPlaceholder'),
        settingModelName: t('settings.modelNamePlaceholder'),
        settingVisionModelName: t('settings.visionModelPlaceholder'),
    });

    if (providerHelpTitle && providerHelpTitle.id === 'providerHelpTitle') providerHelpTitle.textContent = t('settings.helpTitle');
    if (providerHelpText && providerHelpText.id === 'providerHelpText') providerHelpText.textContent = t('settings.helpText');
    applyLocaleTexts({
        modelHelpText: t('settings.modelHelp'),
        visionModelHelpText: t('settings.visionHelp'),
        labelModelName: t('settings.modelName'),
        labelVisionModel: t('settings.visionModel'),
    });
    if (btnTestProviderSettings) btnTestProviderSettings.textContent = t('settings.test');
    if (btnSaveProviderSettings) btnSaveProviderSettings.textContent = t('settings.save');

    const authOptions = document.querySelectorAll('#settingAuthType option');
    if (authOptions.length >= 3) {
        authOptions[0].textContent = t('settings.authNone');
        authOptions[1].textContent = t('settings.authApiKey');
        authOptions[2].textContent = t('settings.authOAuth');
    }
}

function applyLocaleToTextTool() {
    setLocaleElementText(document.querySelector('.text-tool-modal h3'), t('textTool.title'));
    applyLocaleTexts({
        textToolContentLabel: t('textTool.content'),
        textToolFontFamilyLabel: t('textTool.fontFamily'),
        textToolFontStyleLabel: t('textTool.fontStyle'),
        textToolFontSizeLabel: t('textTool.fontSize'),
        textToolColorLabel: t('textTool.color'),
        textToolAlignLabel: t('textTool.align'),
        textToolBoldLabel: t('textTool.bold'),
        textToolItalicLabel: t('textTool.italic'),
        textToolUsageTitle: t('textTool.usage'),
        textToolUsageText: t('textTool.usageText'),
        btnCancelTextTool: t('textTool.cancel'),
        btnApplyTextTool: t('textTool.apply'),
        textToolStyleChalk: t('textTool.styleOptions.chalk'),
        textToolStyleBoard: t('textTool.styleOptions.board'),
        textToolStyleClean: t('textTool.styleOptions.clean'),
        textToolStyleSerif: t('textTool.styleOptions.serif'),
        textToolStyleMono: t('textTool.styleOptions.mono'),
        textToolAlignLeft: t('textTool.alignOptions.left'),
        textToolAlignCenter: t('textTool.alignOptions.center'),
        textToolAlignRight: t('textTool.alignOptions.right'),
    });
    setLocalePlaceholder('textToolContent', t('textTool.contentPlaceholder'));

    const fontOptions = document.querySelectorAll('#textToolFontFamily option');
    if (fontOptions.length >= 7) {
        fontOptions[0].textContent = t('textTool.fontOptions.kaiti');
        fontOptions[1].textContent = t('textTool.fontOptions.jhenghei');
        fontOptions[2].textContent = t('textTool.fontOptions.yahei');
        fontOptions[3].textContent = t('textTool.fontOptions.mingliu');
        fontOptions[4].textContent = t('textTool.fontOptions.arial');
        fontOptions[5].textContent = t('textTool.fontOptions.timesnewroman');
        fontOptions[6].textContent = t('textTool.fontOptions.couriernew');
    }
}

function applyLocaleToChalkboardTools() {
    applyLocaleTitles({
        chalkEraser: t('chalkboard.tools.eraser'),
        chalkWhite: t('chalkboard.tools.chalkWhite'),
        chalkRed: t('chalkboard.tools.chalkRed'),
        chalkYellow: t('chalkboard.tools.chalkYellow'),
        chalkGreen: t('chalkboard.tools.chalkGreen'),
        chalkBlue: t('chalkboard.tools.chalkBlue'),
        chalkSizeSmall: t('chalkboard.tools.sizeSmall'),
        chalkSizeMedium: t('chalkboard.tools.sizeMedium'),
        chalkSizeLarge: t('chalkboard.tools.sizeLarge'),
        chalkSelectButton: t('chalkboard.tools.select'),
        chalkLineButton: t('chalkboard.tools.line'),
        chalkRectButton: t('chalkboard.tools.rect'),
        chalkCircleButton: t('chalkboard.tools.circle'),
        chalkTextButton: t('chalkboard.tools.text'),
        chalkCopyButton: t('chalkboard.tools.copy'),
        chalkCutButton: t('chalkboard.tools.cut'),
        chalkPasteButton: t('chalkboard.tools.paste'),
        chalkClearButton: t('chalkboard.tools.clear'),
        chalkUndoButton: t('chalkboard.tools.undo'),
        chalkRedoButton: currentLocale === 'en-US' ? 'Redo' : '重做',
        chalkUploadButton: t('chalkboard.tools.upload'),
        chalkSaveButton: t('chalkboard.tools.save'),
    });
}

function applyLocaleToFooter() {
    if (btnToggleLog) btnToggleLog.textContent = t('buttons.collapse');
    if (statusTasks) statusTasks.textContent = t('footer.tasks', { count: todoList.length });
}

function updateLocaleUI() {
    applyLocaleToShell();
    applyLocaleToWorkspace();
    applyLocaleToChat();
    applyLocaleToPanels();
    applyLocaleToSettings();
    applyLocaleToTextTool();
    applyLocaleToChalkboardTools();
    applyLocaleToFooter();
    updateLLMStatusText(window.__lastLLMStatus);
    renderSidebarTab();
    renderTodoList();
    renderExps();
    updateChatModeBadges();
    updateChatModelBadgeDisplay(window.__lastLLMStatus || null);
    renderLocalSessionControls();
    renderLocalChatMessages();
    refreshActiveDetailModal();
}

async function setLocale(locale) {
    currentLocale = locale === 'en-US' ? 'en-US' : 'zh-TW';
    localStorage.setItem('ui_locale', currentLocale);
    updateLocaleUI();
    try {
        const pData = await api('/api/remote/profile');
        if (pData && pData.success && pData.profile) {
            await api('/api/remote/profile', {
                method: 'POST',
                body: {
                    machineName: pData.profile.machineName,
                    userName: pData.profile.userName,
                    agentName: pData.profile.agentName,
                    ip: pData.profile.ip,
                    locale: currentLocale
                }
            });
        }
    } catch (err) {
        console.warn('Failed to sync locale to backend remote profile:', err);
    }
}

function toggleLocale() {
    setLocale(currentLocale === 'zh-TW' ? 'en-US' : 'zh-TW');
}

function updateLLMStatusText(status = {}) {
    if (!llmDot || !llmLabel) return;
    window.__lastLLMStatus = status || {};
    if (chatModelBadge && status.modelName) {
        chatModelBadge.dataset.baseModel = status.modelName;
    }
    if (status.available && status.modelReady) {
        llmLabel.textContent = t('titlebar.aiReady');
        if (statusLLM) statusLLM.textContent = `🟢 ${t('titlebar.aiReady')}`;
    } else if (status.available) {
        llmLabel.textContent = t('titlebar.modelNotReady');
        if (statusLLM) statusLLM.textContent = `🟡 ${t('titlebar.modelNotReady')}`;
    } else {
        llmLabel.textContent = t('titlebar.engineNotReady');
        if (statusLLM) statusLLM.textContent = `🔴 ${t('titlebar.engineNotReady')}`;
    }
    updateChatModelBadgeDisplay(status);
}

// ════════════════════════════════════════════════════════
//  RENDER 📋 TODO LIST (center top)
// ════════════════════════════════════════════════════════
function buildTodoRenderSignature() {
    return `${currentLocale}\n${JSON.stringify(Array.isArray(todoList) ? todoList : [])}`;
}

function renderTodoList() {
    const pending = todoList.filter(t => t.status !== 'success' && t.status !== 'failed' && t.status !== 'skipped');
    const done = todoList.filter(t => t.status === 'success' || t.status === 'failed' || t.status === 'skipped');

    todoCount.textContent = todoList.length;
    if (statusTasks) statusTasks.textContent = t('footer.tasks', { count: todoList.length });

    // 每 2 秒輪詢都會呼叫；內容未變就跳過，避免重繪清掉 hover / 選取並打斷點擊。
    const signature = buildTodoRenderSignature();
    if (signature === lastTodoRenderSignature) return;
    lastTodoRenderSignature = signature;

    if (!todoList.length) {
        todoContainer.innerHTML = '';
        if (todoEmpty) {
            todoEmpty.classList.remove('hidden');
            todoContainer.appendChild(todoEmpty);
        }
        return;
    }
    if (todoEmpty) {
        todoEmpty.classList.add('hidden');
    }

    todoContainer.innerHTML = '';
    [...pending, ...done].forEach(task => {
        todoContainer.appendChild(renderTaskCard(task));
    });
}

function renderTaskCard(task) {
    const card = document.createElement('div');
    card.className = 'task-card';
    card.dataset.id = task.id;
    card.dataset.status = task.status;

    const rawProgress = Number(task.progress);
    const progress = task.status === 'success' || task.status === 'failed'
        ? 100
        : Math.min(100, Math.max(0, Number.isFinite(rawProgress) ? rawProgress : 0));
    const progressBarClass = task.status === 'success' ? 'success' : (task.status === 'failed' ? 'failed' : '');
    const spinner = task.status === 'running' ? '<span class="spinner"></span>' : '';

    card.innerHTML = `
        <div class="task-card-top">
          <span class="task-title">${escapeHtml(task.title || '')}</span>
          <div class="task-actions">
            ${spinner}
            ${(task.skillId || task.dynamicCmd) && task.status === 'pending' ? `<button class="btn-task run" title="${escapeHtml(t('buttons.execute'))}" data-id="${escapeHtml(task.id)}">▶</button>` : ''}
            ${task.status !== 'running' ? `<button class="btn-task delete" title="${escapeHtml(t('buttons.delete'))}" data-id="${escapeHtml(task.id)}">✕</button>` : ''}
          </div>
        </div>
        <div class="task-meta">
          <span class="task-category">${escapeHtml(task.category ? localizeCategory(task.category) : t('task.general'))}</span>
          <span class="task-category">${escapeHtml(getActionLabel(getDisplayAction(task.title, task.action || 'install')))}</span>
          <span class="task-status" data-status="${escapeHtml(task.status || '')}">${escapeHtml(localizeStatus(task.status))}</span>
        </div>
        <div class="task-progress">
          <div class="task-progress-bar ${progressBarClass}" style="width:${progress}%"></div>
        </div>
    `;

    card.querySelector('.run')?.addEventListener('click', (e) => { e.stopPropagation(); executeTask(task.id); });
    card.querySelector('.delete')?.addEventListener('click', (e) => { e.stopPropagation(); deleteTask(task.id); });
    card.addEventListener('click', () => showTaskModal(task));

    return card;
}

// ════════════════════════════════════════════════════════
//  TASK ACTIONS
// ════════════════════════════════════════════════════════
async function addRecommendToTodo(item) {
    const localized = getLocalizedItem(item);
    const action = localized.recommendedAction || 'install';
    const data = await api('/api/todo', {
        method: 'POST',
        body: { title: localized.title, description: localized.description, category: localized.category, skillId: localized.id, action },
    });
    if (data.success) {
        applyTodoListSnapshot(data.todoList);
        addUILog(`＋ ${t('task.addedToList', { action: getActionLabel(getDisplayAction(localized.title, action)), title: getActionTitle(localized.title, action) })}`, 'info');
        openTab('todolist');
    } else {
        logTaskFailure('task.addFailed', data);
    }
}

async function addAndExecuteRecommend(item) {
    const localized = getLocalizedItem(item);
    const action = localized.recommendedAction || 'install';
    const data = await api('/api/todo', {
        method: 'POST',
        body: { title: localized.title, description: localized.description, category: localized.category, skillId: localized.id, action },
    });
    if (data.success) {
        applyTodoListSnapshot(data.todoList);
        openTab('todolist');
        const newTask = data.task || data.todoList?.[data.todoList.length - 1];
        if (newTask?.id) {
            addUILog(`▶ ${t('task.startingAction', { action: getActionLabel(getDisplayAction(localized.title, action)), title: getActionTitle(localized.title, action) })}`, 'info');
            appendChatBubble('ai', `🚀 ${t('task.startingProcess', { title: getActionTitle(localized.title, action) })}`);
            expandLog();
            await executeTask(newTask.id);
            if (String(localized.id || '').trim() === 'install_playwright_chromium') {
                await refreshBrowserRuntimeAvailability();
            }
        }
    } else {
        logTaskFailure('task.addFailed', data);
    }
}

async function executeTask(taskId) {
    let task = todoList.find(t => t.id === taskId);
    if (!task) {
        await loadTodo();
        task = todoList.find(t => t.id === taskId);
    }
    const taskTitle = task?.title || taskId;

    if (task) appendChatBubble('ai', `🚀 ${t('task.executionStarted', { title: taskTitle })}`);
    expandLog();

    try {
        const data = await api(`/api/execute/${taskId}`, { method: 'POST' });
        if (data && data.success === false) {
            addUILog(currentLocale === 'en-US'
                ? `❌ Failed to start task: ${taskTitle}`
                : `❌ 任務啟動失敗：${taskTitle}`, 'error');
        } else {
            addUILog(currentLocale === 'en-US'
                ? `▶ Task started: ${taskTitle}`
                : `▶ 任務已啟動：${taskTitle}`, 'info');
            await loadTodo();
            const latestTask = todoList.find(t => t.id === taskId) || task;
            if (String(latestTask?.skillId || '').trim() === 'install_playwright_chromium') {
                monitorBrowserInstallTask(taskId);
            }
        }
    } catch (err) {
        addUILog(currentLocale === 'en-US'
            ? `❌ Task execution error: ${err.message || err}`
            : `❌ 任務執行錯誤：${err.message || err}`, 'error');
    }
}

async function deleteTask(taskId) {
    const data = await api(`/api/todo/${taskId}`, { method: 'DELETE' });
    if (data.success) applyTodoListSnapshot(data.todoList);
    else { logTaskFailure('task.deleteFailed', data); }
}

// ════════════════════════════════════════════════════════
//  CHAT
// ════════════════════════════════════════════════════════
async function sendChat() {
    // 如果目前正在處理中，點擊就是「中斷」
    if (isModePending(activeChatMode)) {
        const controller = getActiveAbortController(activeChatMode);
        controller?.abort();
        updateSendButtonState();
        return;
    }

    const msg = chatInput.value.trim();
    if (!msg) return;
    if (activeChatMode === 'local' && getActiveRemoteSession() && /(^|\s)@/.test(msg)) {
        switchChatMode('remote');
    }
    if (activeChatMode === 'remote' && !getActiveRemoteSession()) {
        appendChatBubble('system', t('remote.noSession'), [], { container: remoteChatMessages, forceSystem: true });
        return;
    }
    const chalkboardAttachment = isChalkboardAttachmentEnabled ? buildChalkboardChatAttachment() : null;
    chatInput.value = '';
    chatInput.style.height = '';


    if (activeChatMode === 'remote') {
        appendChatBubble('user', msg, [], {
            container: remoteChatMessages,
            senderLabel: remoteProfile?.userName || 'Me',
            actorScope: 'local',
        });
    } else {
        appendChatBubble('user', chalkboardAttachment
            ? `${msg}\n\n${currentLocale === 'en-US' ? '[Chalkboard image attached for AI reference]' : '[已附上 Chalkboard 圖片供 AI 參考]'}`
            : (isChalkboardAttachmentEnabled
                ? `${msg}\n\n${currentLocale === 'en-US' ? '[Chalkboard attachment failed: no sendable content on the current canvas]' : '[Chalkboard 附件失敗：目前畫布沒有可傳送的內容]'}`
                : msg));
    }
    const currentMode = activeChatMode;
    const currentRemoteSessionId = currentMode === 'remote' ? selectedRemoteSessionId : '';
    const currentRequestLocale = currentLocale;
    const currentLocalSession = currentMode === 'local' ? getActiveLocalChatSession() : null;
    let remoteFollowUp = null;
    const thinkId = appendThinking(currentMode === 'remote' ? remoteChatMessages : chatMessages);
    const agentRunId = currentMode === 'local'
        ? `agent-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
        : '';
    const stopAgentStatusPolling = agentRunId
        ? startAgentStatusPolling(agentRunId, thinkId, currentMode === 'remote' ? remoteChatMessages : chatMessages)
        : () => {};

    // 初始化中斷控制
    const requestAbortController = new AbortController();
    const requestContext = currentMode === 'local' ? {
        controller: requestAbortController,
        sessionId: currentLocalSession?.id || '',
        thinkingId: thinkId,
        stopPolling: stopAgentStatusPolling,
        invalidated: false,
    } : null;
    if (requestContext) localChatRequestContext = requestContext;
    setThinkingIdForMode(currentMode, thinkId);
    setActiveAbortController(requestAbortController, currentMode);
    if (currentMode === 'remote') {
        setRemotePendingRoles({ local: false, remote: false });
    }
    updateSendButtonState();

    // 切換按鈕狀態為 Stop
    const iconSend = btnSend.querySelector('.icon-send');
    const iconStop = btnSend.querySelector('.icon-stop');
    btnSend.classList.add('stop');
    btnSend.title = currentLocale === 'en-US' ? 'Stop' : '停止';
    iconSend?.classList.add('hidden');
    iconStop?.classList.remove('hidden');

    try {
        const data = currentMode === 'remote'
            ? await (async () => {
                const targets = resolveRemoteTargets(msg);
                if (targets.includes('local-ai') && targets.includes('remote-ai')) {
                    setRemotePendingRoles({ local: true, remote: true });
                    updatePendingStatusRow();
                    addUILog(currentLocale === 'en-US'
                        ? '🤝 Double Agent Mode: Local AI answers first, Remote AI follow-up queued'
                        : '🤝 Double Agent Mode：本地 AI 先回，遠端 AI 補充已排入佇列', 'info');
                    const reportFollowUpFailure = (message) => {
                        addUILog(currentLocale === 'en-US'
                            ? `❌ Remote AI follow-up failed: ${message}`
                            : `❌ 遠端 AI 補充失敗：${message}`, 'error');
                        appendChatBubble('system', `Remote AI follow-up failed: ${message}`, [], {
                            container: remoteChatMessages,
                            forceSystem: true,
                        });
                    };
                    remoteFollowUp = async () => {
                        try {
                            const result = await api(`/api/remote/session/${currentRemoteSessionId}/message`, {
                                method: 'POST',
                                body: {
                                    text: msg,
                                    mode: 'user',
                                    target: 'remote-ai',
                                    locale: currentRequestLocale,
                                },
                                signal: requestAbortController.signal,
                            });
                            if (result?.success === false) {
                                reportFollowUpFailure(result.error || 'unknown error');
                            }
                        } catch (error) {
                            if (requestAbortController.signal.aborted || error.name === 'AbortError') throw error;
                            reportFollowUpFailure(error.message || 'unknown error');
                        }
                    };
                    appendChatBubble('system', currentLocale === 'en-US' ? 'Local AI is replying first. Remote AI will follow up when ready.' : '先由本地 AI 回覆，遠端 AI 準備好後再補充。', [], {
                        container: remoteChatMessages,
                        forceSystem: true,
                    });
                    return api(`/api/remote/session/${currentRemoteSessionId}/message`, {
                        method: 'POST',
                        body: {
                            text: msg,
                            mode: 'local-ai',
                            target: 'remote-user',
                            locale: currentRequestLocale,
                            skipUserEcho: true,
                        },
                        signal: requestAbortController.signal
                    });
                }
                if (targets.includes('local-ai')) {
                    setRemotePendingRoles({ local: true, remote: false });
                    updatePendingStatusRow();
                    addUILog(currentLocale === 'en-US'
                        ? '🤖 Routing message to Local AI'
                        : '🤖 訊息交由本地 AI 處理', 'info');
                    const localAiTarget = 'remote-user';
                    return api(`/api/remote/session/${currentRemoteSessionId}/message`, {
                        method: 'POST',
                        body: {
                            text: msg,
                            mode: 'local-ai',
                            target: localAiTarget,
                            locale: currentRequestLocale,
                        },
                        signal: requestAbortController.signal
                    });
                }
                if (targets.includes('remote-ai') || targets.includes('remote-user')) {
                    setRemotePendingRoles({ local: false, remote: targets.includes('remote-ai') });
                    updatePendingStatusRow();
                    addUILog(currentLocale === 'en-US'
                        ? `🌐 Routing message to ${targets.includes('remote-ai') ? 'Remote AI' : 'Remote User'}`
                        : `🌐 訊息轉送至${targets.includes('remote-ai') ? '遠端 AI' : '遠端使用者'}`, 'info');
                    return api(`/api/remote/session/${currentRemoteSessionId}/message`, {
                        method: 'POST',
                        body: {
                            text: msg,
                            mode: remoteSendMode?.value || 'user',
                            target: targets.includes('remote-ai') ? 'remote-ai' : 'remote-user',
                            locale: currentRequestLocale,
                        },
                        signal: requestAbortController.signal
                    });
                }
                return { success: true };
            })()
            : await api('/api/chat', {
                method: 'POST',
                body: {
                    message: msg,
                    chalkboard: chalkboardAttachment,
                    locale: currentLocale,
                    remoteSessionId: '',
                    localChatSessionId: currentLocalSession?.id || '',
                    history: currentLocalSession?.history || [],
                    agentRunId,
                },
                signal: requestAbortController.signal
            });

        if (requestContext?.invalidated) return;
        removeThinking(thinkId);

        if (data.success) {
            setThinkingIdForMode(currentMode, '');
            if (currentMode === 'remote') {
                await loadRemoteProfileAndState();
                requestAbortController.signal.throwIfAborted();
                if (remoteFollowUp) {
                    setRemotePendingRoles({ local: false, remote: true });
                    updatePendingStatusRow();
                    await remoteFollowUp();
                }
            } else {
                $$('.suggestions-container').forEach(el => el.remove());
                if (currentLocalSession && Array.isArray(data.history)) {
                    currentLocalSession.history = data.history;
                    touchLocalChatSession(currentLocalSession.id);
                }
                const chalkControl = extractChalkboardControlFromReply(data.reply || '');
                appendChatBubble('ai', chalkControl.displayText || data.reply, data.suggestions, {
                    localChatSessionId: currentLocalSession?.id,
                    pendingActions: data.pendingActions,
                });
                // AI 引擎未就緒（落到關鍵字模式）時，明確顯示原因與下一步，而不是靜默降級。
                if (data.aiWarning) {
                    appendChatBubble('system', `⚠️ ${data.aiWarning}`, [], {
                        container: chatMessages,
                        localChatSessionId: currentLocalSession?.id,
                        forceSystem: true,
                    });
                }
                const autoDraft = data.chalkboardDraft || chalkControl.draft || buildAutoChalkboardDraft(msg, chalkControl.displayText || data.reply || '');
                if (autoDraft) {
                    applyAgentChalkboardDraft(autoDraft, {
                        actorScope: 'local',
                        signal: requestAbortController.signal,
                    });
                }
                if (data.sopChanged) {
                    refreshSidebarDataSoon();
                }
                if (data.task) {
                    await loadTodo();
                    if (requestContext?.invalidated) return;
                    openTab('todolist');
                    if (todoList.length > 0) expandLog();
                }
                if (!requestAbortController.signal.aborted && data.executeTaskId && !data.executeTaskId.includes('CLEAR') && !data.executeTaskId.includes('DELETE')) {
                    executeTask(data.executeTaskId);
                }
            }
        } else {
            setThinkingIdForMode(currentMode, '');
            // 顯示後端回傳的真實原因（data.error），而不是籠統的「出錯了」。
            const detail = data.error ? (currentLocale === 'en-US' ? ` — ${data.error}` : ` — ${data.error}`) : '';
            appendChatBubble('system', (currentLocale === 'en-US' ? 'Sorry, that request failed.' : '抱歉，這筆請求失敗了。') + detail, [], {
                container: currentMode === 'remote' ? remoteChatMessages : chatMessages,
                localChatSessionId: currentLocalSession?.id,
                forceSystem: currentMode === 'remote',
            });
        }
    } catch (err) {
        if (requestContext?.invalidated) return;
        removeThinking(thinkId);
        setThinkingIdForMode(currentMode, '');
        if (requestAbortController.signal.aborted || err.name === 'AbortError') {
            appendChatBubble(currentMode === 'remote' ? 'system' : 'ai', currentLocale === 'en-US' ? 'Cancelled by user' : '使用者中斷', [], {
                container: currentMode === 'remote' ? remoteChatMessages : chatMessages,
                localChatSessionId: currentLocalSession?.id,
                forceSystem: currentMode === 'remote',
            });
        } else {
            console.error('[Chat] Error:', err);
            appendChatBubble(currentMode === 'remote' ? 'system' : 'ai', currentMode === 'remote' ? t('remote.connectFailed', { error: err.message }) : t('chat.connectionError'), [], {
                container: currentMode === 'remote' ? remoteChatMessages : chatMessages,
                localChatSessionId: currentLocalSession?.id,
                forceSystem: currentMode === 'remote',
            });
        }
    } finally {
        stopAgentStatusPolling();
        // 恢復按鈕狀態
        btnSend.classList.remove('stop');
        if (currentMode === 'remote') {
            setRemotePendingRoles({ local: false, remote: false });
        }
        if (getActiveAbortController(currentMode) === requestAbortController) {
            setActiveAbortController(null, currentMode);
        }
        if (requestContext && localChatRequestContext === requestContext) {
            localChatRequestContext = null;
        }
        updateSendButtonState();
    }
}

function appendAgentActionConsent(pendingActions = [], container = chatMessages, sessionId = selectedLocalChatSessionId) {
    if (!Array.isArray(pendingActions) || !container) return;
    pendingActions.forEach((pending) => {
        if (!pending?.id) return;
        const detail = pending.description || `${pending.action || 'action'}: ${pending.sopId || pending.taskId || pending.mode || 'unknown'}`;
        const expired = Date.parse(pending.expiresAt) <= Date.now();
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn-suggest';
        button.textContent = pending.status === 'confirmed'
            ? (currentLocale === 'en-US' ? 'Confirmed' : '已確認')
            : pending.status === 'failed'
                ? (currentLocale === 'en-US' ? 'Confirmation failed — request the action again' : '確認未完成，請重新提出動作')
                : expired
                    ? (currentLocale === 'en-US' ? 'Confirmation expired — request the action again' : '確認已過期，請重新提出動作')
                    : (currentLocale === 'en-US' ? `Confirm ${detail}` : `確認執行 ${detail}`);
        button.title = detail;
        button.disabled = Boolean(pending.status) || expired;
        button.addEventListener('click', async () => {
            if (pending.status || isModePending('local')) return;
            const session = localChatSessions.find((item) => item.id === sessionId);
            if (!session) return;
            button.disabled = true;
            const controller = new AbortController();
            const requestContext = { controller, sessionId: session.id, invalidated: false };
            localChatRequestContext = requestContext;
            setActiveAbortController(controller, 'local');
            updateSendButtonState();
            try {
                const data = await api('/api/chat', {
                    method: 'POST',
                    body: {
                        approvedActionId: pending.id,
                        localChatSessionId: session.id,
                        history: session.history,
                        locale: currentLocale,
                    },
                    signal: controller.signal,
                });
                if (requestContext.invalidated) return;
                pending.status = data.success ? 'confirmed' : 'failed';
                if (data.success && Array.isArray(data.history)) session.history = data.history;
                appendChatBubble('system', data.success ? (data.reply || detail) : (data.error || 'Action confirmation failed'), [], {
                    localChatSessionId: session.id,
                    forceSystem: true,
                    pendingActions: data.pendingActions,
                });
                if (data.task) {
                    await loadTodo();
                    if (requestContext.invalidated) return;
                    openTab('todolist');
                }
                if (data.sopChanged) refreshSidebarDataSoon();
                if (data.executeTaskId) {
                    if (controller.signal.aborted) {
                        appendChatBubble('system', currentLocale === 'en-US'
                            ? 'Stopped before execution; the task remains queued.'
                            : '已在執行前停止；任務仍保留在工作清單。', [], { localChatSessionId: session.id, forceSystem: true });
                    } else {
                        executeTask(data.executeTaskId);
                    }
                }
            } catch (error) {
                if (requestContext.invalidated) return;
                pending.status = 'failed';
                appendChatBubble('system', error.name === 'AbortError'
                    ? (currentLocale === 'en-US' ? 'Confirmation interrupted. Check the task list before requesting it again.' : '確認流程已中斷；再次提出動作前，請先檢查工作清單。')
                    : error.message, [], { localChatSessionId: session.id, forceSystem: true });
            } finally {
                if (!requestContext.invalidated) {
                    touchLocalChatSession(session.id);
                    if (selectedLocalChatSessionId === session.id) renderLocalChatMessages();
                }
                if (getActiveAbortController('local') === controller) setActiveAbortController(null, 'local');
                if (localChatRequestContext === requestContext) localChatRequestContext = null;
                updateSendButtonState();
            }
        });
        container.appendChild(button);
    });
}

function appendChatBubble(role, text, suggestions = [], options = {}) {
    suggestions = [];
    const isAI = role === 'ai';
    const isSystem = role === 'system' || options.forceSystem;
    const imageDataUrl = normalizeImageDataUrl(options.imageDataUrl);
    const container = options.container || chatMessages;
    const shouldStick = isContainerPinnedToBottom(container);
    if (!options.fromRender && !options.skipHistory && container === chatMessages) {
        addLocalSessionMessage(role, text, suggestions, options);
    }
    if (container === chatMessages && options.localChatSessionId && options.localChatSessionId !== selectedLocalChatSessionId) return;
    const div = document.createElement('div');
    const actorScope = options.actorScope || (container === remoteChatMessages || options.isRemote ? 'remote' : 'local');
    const chatScopeClass = actorScope === 'remote' ? 'remote-chat-bubble' : 'local-chat-bubble';
    div.className = `message ${chatScopeClass} ${isSystem ? 'system-message' : (isAI ? 'ai-message' : 'user-message')}`;

    if (isSystem) {
        div.innerHTML = `
            <div class="msg-bubble-wrapper">
                <div class="msg-bubble markdown-body">${renderMarkdown(linkifyPlainUrls(text))}</div>
            </div>
        `;
        bindExternalLinks(div);
    } else if (isAI) {
        // 設定 marked 選項 (若 library 已載入)
        const htmlContent = highlightMentionsInHtml(renderMarkdown(linkifyPlainUrls(text)), options.highlightNames || getMentionHighlightNames());

        let suggestionsHtml = '';
        if (suggestions && suggestions.length > 0) {
            suggestionsHtml = `
                <div class="suggestions-container">
                    ${suggestions.map((s) => {
                const item = typeof s === 'string' ? { label: s, action: '', sopId: '', taskId: '', mode: '' } : s;
                return `<button class="btn-suggest" data-action="${escapeHtml(item.action || '')}" data-sop-id="${escapeHtml(item.sopId || '')}" data-task-id="${escapeHtml(item.taskId || '')}" data-mode="${escapeHtml(item.mode || '')}">${escapeHtml(item.label || '')}</button>`;
            }).join('')}
                </div>`;
        }

        div.innerHTML = `
            <div class="msg-avatar-col">
                <div class="msg-avatar">🤖</div>
                <button class="btn-speak" title="宣讀回覆">
                    <svg viewBox="0 0 20 20" fill="currentColor" width="12" height="12">
                        <path fill-rule="evenodd" d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 2.929a1 1 0 011.414 0A9.972 9.972 0 0119 10a9.972 9.972 0 01-2.929 7.071 1 1 0 01-1.414-1.414A7.971 7.971 0 0017 10c0-2.21-.894-4.208-2.343-5.657a1 1 0 010-1.414zm-2.829 2.828a1 1 0 011.415 0A5.983 5.983 0 0115 10a5.983 5.983 0 01-1.757 4.243 1 1 0 01-1.415-1.415A3.984 3.984 0 0013 10a3.984 3.984 0 00-1.172-2.828 1 1 0 010-1.415z" clip-rule="evenodd" />
                    </svg>
                </button>
            </div>
            <div class="msg-bubble-wrapper">
                ${options.senderLabel ? `<div class="remote-chat-author">${escapeHtml(options.senderLabel)}</div>` : ''}
                <div class="msg-bubble markdown-body">${htmlContent}</div>
                ${imageDataUrl ? `<img class="remote-image" alt="shared screen">` : ''}
                ${imageDataUrl ? `<div class="image-action-row"><button class="btn-inline-save" type="button">${t('remote.saveImage')}</button></div>` : ''}
                ${suggestionsHtml}
            </div>
        `;
        bindExternalLinks(div);
        div.querySelector('.btn-speak').addEventListener('click', () => speakText(text, div.querySelector('.btn-speak')));

        // 建議按鈕點擊事件
        div.querySelectorAll('.btn-suggest').forEach(btn => {
            btn.addEventListener('click', async () => {
                const action = btn.dataset.action || '';
                if (action) {
                    btn.disabled = true;
                    try {
                        addUILog(currentLocale === 'en-US'
                            ? `🖱 Suggestion clicked: ${action}${btn.dataset.sopId ? ` (${btn.dataset.sopId})` : ''}`
                            : `🖱 已點擊建議按鈕：${action}${btn.dataset.sopId ? `（${btn.dataset.sopId}）` : ''}`, 'info');
                        const result = await handleDirectiveAction({
                            action,
                            sopId: btn.dataset.sopId || '',
                            taskId: btn.dataset.taskId || '',
                            mode: btn.dataset.mode || '',
                            label: btn.textContent || '',
                            contextText: text || '',
                        });
                        if (result?.summary) {
                            appendChatBubble('system', result.summary, [], {
                                container,
                                forceSystem: true,
                            });
                        }
                    } finally {
                        btn.disabled = false;
                    }
                    return;
                }
                chatInput.value = btn.textContent;
                sendChat();
            });
        });
    } else {
        div.innerHTML = `
            <div class="msg-avatar">👤</div>
            <div class="msg-bubble-wrapper">
                ${options.senderLabel ? `<div class="remote-chat-author">${escapeHtml(options.senderLabel)}</div>` : ''}
                <div class="msg-bubble markdown-body">${highlightMentionsInHtml(renderMarkdown(linkifyPlainUrls(text)), options.highlightNames || getMentionHighlightNames())}</div>
                ${imageDataUrl ? `<img class="remote-image" alt="shared screen">` : ''}
                ${imageDataUrl ? `<div class="image-action-row"><button class="btn-inline-save" type="button">${t('remote.saveImage')}</button></div>` : ''}
            </div>
        `;
        bindExternalLinks(div);
    }
    const sharedImage = div.querySelector('.remote-image');
    if (sharedImage && imageDataUrl) sharedImage.src = imageDataUrl;
    const avatarEl = div.querySelector('.msg-avatar');
    if (avatarEl && !isSystem) {
        avatarEl.innerHTML = isAI ? '&#129302;' : '&#128100;';
    }
    div.querySelector('.btn-inline-save')?.addEventListener('click', () => saveSharedImage(imageDataUrl));
    if (container === chatMessages) {
        appendAgentActionConsent(options.pendingActions, div.querySelector('.msg-bubble-wrapper'), options.localChatSessionId || selectedLocalChatSessionId);
    }

    container.appendChild(div);
    if (shouldStick) {
        container.scrollTop = container.scrollHeight;
    }
    return div;
}

let speechSynth = window.speechSynthesis;
let currentUtterance = null;

function speakText(text, btn) {
    if (speechSynth.speaking) {
        speechSynth.cancel();
        if (currentUtterance && currentUtterance._btn) {
            currentUtterance._btn.classList.remove('speaking');
        }
        return;
    }

    // 移除 [ACTION:...] 標籤與 Emoji 再朗讀
    let cleanText = text.replace(/\[ACTION:.*?\]/g, '');
    // 移除常見的 Unicode Emoji
    cleanText = cleanText.replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F900}-\u{1F9FF}\u{1F1E6}-\u{1F1FF}]/gu, '');
    cleanText = cleanText.trim();

    if (!cleanText) return;

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = 'zh-TW';
    utterance.rate = 1.0;
    utterance._btn = btn;

    utterance.onstart = () => btn.classList.add('speaking');
    utterance.onend = () => btn.classList.remove('speaking');
    utterance.onerror = () => btn.classList.remove('speaking');

    currentUtterance = utterance;
    speechSynth.speak(utterance);
}

function appendThinking(container = chatMessages, forcedId = '') {
    const id = forcedId || ('thinking-' + Date.now());
    const shouldStick = isContainerPinnedToBottom(container);
    const div = document.createElement('div');
    div.className = 'message ai-message';
    div.id = id;
    div.innerHTML = `<div class="msg-avatar">🤖</div><div class="msg-bubble thinking-dots"><span class="thinking-status-text">${currentLocale === "en-US" ? "Thinking..." : "思考中"}</span></div>`;
    const avatarEl = div.querySelector('.msg-avatar');
    if (avatarEl) avatarEl.innerHTML = '&#129302;';
    container.appendChild(div);
    if (shouldStick) {
        container.scrollTop = container.scrollHeight;
    }
    return id;
}

function updateThinkingStatus(id, status = {}) {
    const el = document.getElementById(id);
    if (!el) return;
    const target = el.querySelector('.thinking-status-text') || el.querySelector('.msg-bubble');
    if (!target) return;
    const label = status.label || (currentLocale === 'en-US' ? 'Thinking' : '思考中');
    const detail = status.detail ? ` · ${status.detail}` : '';
    // 串流生成中：把已生成的部分文本（status.partial）即時顯示為預覽，
    // 讓等待時能看到 AI 正在逐字輸出，而不是只有「思考中」。
    const partial = (status.partial || '').trim();
    if (partial) {
        target.textContent = `${label}${detail}`;
        let preview = el.querySelector('.thinking-partial');
        if (!preview) {
            preview = document.createElement('div');
            preview.className = 'thinking-partial';
            preview.style.marginTop = '6px';
            preview.style.whiteSpace = 'pre-wrap';
            preview.style.opacity = '0.75';
            target.parentElement.appendChild(preview);
        }
        preview.textContent = partial;
    } else {
        target.textContent = `${label}${detail}`;
        el.querySelector('.thinking-partial')?.remove();
    }
}

function startAgentStatusPolling(runId, thinkId, container = chatMessages) {
    let stopped = false;
    let lastPhase = '';
    let lastPartial = '';
    const poll = async () => {
        if (stopped || !document.getElementById(thinkId)) return;
        try {
            const status = await api(`/api/agent-status/${encodeURIComponent(runId)}`);
            if (stopped) return;
            const partial = status.partial || '';
            const changed =
                (status.phase && status.phase !== lastPhase) ||
                status.detail ||
                partial !== lastPartial;
            if (changed) {
                lastPhase = status.phase || lastPhase;
                lastPartial = partial;
                updateThinkingStatus(thinkId, status);
                if (isContainerPinnedToBottom(container)) {
                    container.scrollTop = container.scrollHeight;
                }
            }
        } catch {
            // Best-effort status only; the chat response remains authoritative.
        }
    };
    poll();
    const timer = setInterval(poll, 900);
    return () => {
        stopped = true;
        clearInterval(timer);
    };
}
function removeThinking(id) { document.getElementById(id)?.remove(); }

function isLogPinnedToBottom() {
    const threshold = 24;
    if (activeBottomTab !== 'logs') return false;
    return logBody.scrollTop + logBody.clientHeight >= logBody.scrollHeight - threshold;
}

function isProgressLogMessage(message) {
    return /%|#{3,}|pulling|downloading|extracting|verifying|MB\s*\/|GB\s*\/|^\.\.\.\s*[\\\/|~-]$|[█▏▎▍▌▋▊▉]/i.test(message);
}

function clearChatMessages() {
    if (activeChatMode === 'remote') {
        disconnectRemoteSession();
        return;
    }
    const confirmMsg = currentLocale === 'en-US'
        ? 'Clear all chat history?'
        : '確定要清除所有對話紀錄嗎？';
    if (confirm(confirmMsg)) {
        const session = getActiveLocalChatSession();
        if (session) {
            invalidateLocalChatRequest(session.id);
            session.messages = [];
            session.history = [];
            touchLocalChatSession(session.id);
        }
        renderLocalSessionControls();
        renderLocalChatMessages();
        const logMsg = currentLocale === 'en-US'
            ? '💬 Chat history cleared'
            : '💬 對話紀錄已清除';
        addUILog(logMsg, 'info');
    }
}

async function saveRemoteProfile() {
    const data = await api('/api/remote/profile', {
        method: 'POST',
        body: {
            agentName: remoteAgentNameInput?.value.trim(),
            userName: remoteUserNameInput?.value.trim(),
            locale: currentLocale,
        }
    });
    if (data.success) {
        remoteProfile = data.profile;
        syncRemoteProfileDirty(false);
        addUILog(t('remote.profileSaved'), 'success');
        await loadRemoteProfileAndState();
    } else {
        addUILog(t('remote.profileSaveFailed', { error: data.error || 'unknown' }), 'error');
    }
}

async function connectRemotePeer() {
    const currentSession = getActiveRemoteSession();
    if (currentSession && (currentSession.status === 'active' || currentSession.status === 'pending_approval')) {
        await disconnectRemoteSession();
        return;
    }
    const host = remoteHostInput?.value.trim();
    if (!host) return;
    const data = await api('/api/remote/connect', {
        method: 'POST',
        body: { host }
    });
    if (data.success) {
        selectedRemoteSessionId = data.session?.id || selectedRemoteSessionId;
        addUILog(t('remote.connectSuccess'), 'info');
        switchChatMode('remote');
        appendChatBubble('system', `${t('remote.connectingTo', { host })} ${t('remote.waitingResponse')}`, [], { container: remoteChatMessages, forceSystem: true });
        await loadRemoteProfileAndState();
    } else {
        appendChatBubble('system', t('remote.connectFailed', { error: data.error || 'unknown' }), [], { container: remoteChatMessages, forceSystem: true });
    }
}

async function respondRemoteRequest(accept) {
    if (!pendingRemoteRequestId) return;
    const data = await api(`/api/remote/session/${pendingRemoteRequestId}/respond`, {
        method: 'POST',
        body: { accept }
    });
    if (!data.success) {
        // 邀請可能已逾時或被對方取消；強制取回完整狀態，仍有效的邀請會重新彈出，失效的則收掉視窗。
        addUILog(t('remote.respondFailed', { error: data.error || 'unknown' }), 'error');
        lastRemoteStateTick = 0;
        await loadRemoteProfileAndState();
        return;
    }
    remoteRequestOverlay?.classList.remove('visible');
    pendingRemoteRequestId = '';
    if (accept) {
        selectedRemoteSessionId = data.session?.id || selectedRemoteSessionId;
        switchChatMode('remote');
        appendChatBubble('system', t('remote.requestAccepted'), [], { container: remoteChatMessages, forceSystem: true });
    }
    await loadRemoteProfileAndState();
}

async function disconnectRemoteSession() {
    const session = getActiveRemoteSession();
    if (!session) return;
    if (!confirm(t('remote.disconnectConfirm'))) return;
    const reason = session.status === 'pending_approval'
        ? 'Connection cancelled by local user.'
        : 'Disconnected by local user.';
    await api(`/api/remote/session/${session.id}/disconnect`, {
        method: 'POST',
        body: { reason }
    });
    if (session.status === 'pending_approval') {
        appendChatBubble('system', currentLocale === 'en-US' ? 'Connection invitation cancelled.' : '連線邀請已取消。', [], {
            container: remoteChatMessages,
            forceSystem: true,
        });
    }
    await loadRemoteProfileAndState();
}

async function deleteRemoteSessionTab(sessionId = '') {
    const session = (remoteState.sessions || []).find((item) => item.id === sessionId);
    if (!session) return;
    if (session.status === 'active') {
        appendChatBubble('system', t('remote.keepActiveRemoteSession'), [], {
            container: remoteChatMessages,
            forceSystem: true,
        });
        return;
    }
    if (!confirm(t('remote.deleteRemoteSessionConfirm'))) return;
    const data = await api(`/api/remote/session/${sessionId}`, { method: 'DELETE' });
    if (!data.success) {
        appendChatBubble('system', data.error || 'Delete failed', [], {
            container: remoteChatMessages,
            forceSystem: true,
        });
        return;
    }
    if (selectedRemoteSessionId === sessionId) {
        const next = (data.sessions || []).find((item) => item.status === 'active') || (data.sessions || [])[0] || null;
        selectedRemoteSessionId = next?.id || '';
        localStorage.setItem('selected_remote_session_id', selectedRemoteSessionId || '');
    }
    await loadRemoteProfileAndState();
}

async function shareRemoteScreen() {
    const session = getActiveRemoteSession();
    if (!session) {
        appendChatBubble('system', t('remote.noSession'), [], { container: remoteChatMessages, forceSystem: true });
        return;
    }

    let stream = null;
    try {
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        const video = document.createElement('video');
        video.srcObject = stream;
        await video.play();
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 1280;
        canvas.height = video.videoHeight || 720;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageDataUrl = canvas.toDataURL('image/png', 0.92);
        const data = await api(`/api/remote/session/${session.id}/share-screen`, {
            method: 'POST',
            body: {
                imageDataUrl,
                caption: currentLocale === 'en-US' ? 'Sent current screen image' : '傳送目前畫面',
            }
        });
        if (data.success) {
            addUILog(t('remote.screenShared'), 'success');
            await loadRemoteProfileAndState();
        } else {
            appendChatBubble('system', t('remote.screenFailed', { error: data.error || 'unknown' }), [], { container: remoteChatMessages, forceSystem: true });
        }
    } catch (error) {
        appendChatBubble('system', t('remote.screenFailed', { error: error.message }), [], { container: remoteChatMessages, forceSystem: true });
    } finally {
        stream?.getTracks().forEach((track) => track.stop());
    }
}

async function attachRemoteFile(file) {
    const session = getActiveRemoteSession();
    if (!session) {
        appendChatBubble('system', t('remote.noSession'), [], { container: remoteChatMessages, forceSystem: true });
        return;
    }
    if (!file) return;
    if (file.size > 256 * 1024) {
        appendChatBubble('system', t('remote.fileTooLarge'), [], { container: remoteChatMessages, forceSystem: true });
        return;
    }
    const text = await file.text();
    const preview = text.slice(0, 12000);
    const payload = [
        t('remote.fileAttached', { fileName: file.name }),
        '',
        '```text',
        preview,
        '```',
    ].join('\n');
    chatInput.value = payload;
    switchChatMode('remote');
    await sendChat();
}

// ════════════════════════════════════════════════════════
//  LOG PANEL
// ════════════════════════════════════════════════════════
// 伺服器端只保留最新 500 筆；前端節點數也設上限，避免長時間執行後 DOM 無限成長。
const LOG_ENTRY_LIMIT = 600;

function trimLogEntries() {
    while (logEntries.childElementCount > LOG_ENTRY_LIMIT) {
        logEntries.firstElementChild.remove();
    }
}

function addLogEntry(logItem) {
    const cleanMsg = stripAnsi(logItem.message);
    const emptyEl = logEntries.querySelector('.log-empty');
    const shouldStickToBottom = isLogPinnedToBottom();
    if (emptyEl) emptyEl.remove();

    // 檢查是否為進度條或是相似內容的重複更新 (Progress Update)
    // 判斷邏輯：包含百分比、或是包含一連串的 # 字符、或是有明確的 progress 標記
    // 加入 common 關鍵字如 pulling, downloading, extracting 等
    const isProgress = isProgressLogMessage(cleanMsg);
    const lastEntry = logEntries.lastElementChild;

    if (isProgress && lastEntry) {
        // 如果內容相似度高（例如都是下載進度）或最後一筆也是進度條，則原地更新
        const lastMsg = stripAnsi(lastEntry.querySelector('span:last-child')?.textContent || '');
        const isLastProgress = isProgressLogMessage(lastMsg);

        if (isLastProgress) {
            const time = logItem.timestamp ? new Date(logItem.timestamp).toLocaleTimeString('zh-TW', { hour12: false }) : '';
            lastEntry.className = `log-entry ${logItem.level || 'info'}`;
            lastEntry.innerHTML = `<span class="log-time">${time}</span><span>${escapeHtml(cleanMsg)}</span>`;
            if (shouldStickToBottom) {
                logBody.scrollTop = logBody.scrollHeight;
            }
            return;
        }
    }

    // 避免非進度條的完全相同訊息重複出現（舊邏輯保留並優化）
    if (!isProgress && lastEntry && stripAnsi(lastEntry.querySelector('span:last-child')?.textContent) === cleanMsg) {
        return;
    }

    const level = logItem.level || 'info';
    const time = logItem.timestamp ? new Date(logItem.timestamp).toLocaleTimeString('zh-TW', { hour12: false }) : '';
    const el = document.createElement('div');
    el.className = `log-entry ${level}`;
    el.innerHTML = `<span class="log-time">${time}</span><span>${escapeHtml(cleanMsg)}</span>`;
    logEntries.appendChild(el);
    trimLogEntries();
    if (shouldStickToBottom) {
        logBody.scrollTop = logBody.scrollHeight;
    }
}

async function queueSopTodo(sop) {
    const localized = getLocalizedItem(sop);
    const action = localized.recommendedAction || 'install';
    const data = await api('/api/todo', {
        method: 'POST',
        body: {
            title: localized.name || localized.id,
            description: localized.id || '',
            category: localized.category || 'SOP',
            skillId: localized.id,
            action
        },
    });
    return { localized, action, data };
}

async function addSopToTodo(sop) {
    const { localized, action, data } = await queueSopTodo(sop);
    if (data.success) {
        applyTodoListSnapshot(data.todoList);
        addUILog(`＋ ${t('task.addedSOPToList', { action: getActionLabel(getDisplayAction(localized.name || localized.id, action)), name: localized.name || localized.id })}`, 'info');
        openTab('todolist');
    } else {
        logTaskFailure('task.addFailed', data);
    }
}

async function addAndExecuteSop(sop) {
    const { localized, action, data } = await queueSopTodo(sop);
    if (data.success) {
        applyTodoListSnapshot(data.todoList);
        openTab('todolist');
        const newTask = data.task || data.todoList?.[data.todoList.length - 1];
        if (newTask?.id) {
            addUILog(`▶ ${t('task.startingSOPAction', { action: getActionLabel(getDisplayAction(localized.name || localized.id, action)), name: localized.name || localized.id })}`, 'info');
            appendChatBubble('ai', `🚀 ${t('task.startingSOPProcess', { name: localized.name || localized.id, action: getActionLabel(getDisplayAction(localized.name || localized.id, action)) })}`);
            expandLog();
            await executeTask(newTask.id);
        }
    } else {
        logTaskFailure('task.addFailed', data);
    }
}

function addUILog(msg, level = 'info') {
    addLogEntry({ message: msg, level, timestamp: new Date().toISOString() });
}

// api() 把網路與非 JSON 錯誤也包成 { success:false }，不寫進工作日誌的話點擊會完全沒有反應。
function logTaskFailure(key, data) {
    addUILog(`❌ ${t(key)}${data?.error ? `: ${data.error}` : ''}`, 'error');
}

function formatDiagnosticValue(value) {
    if (value === true) return t('diagnostics.ready');
    if (value === false || value === '' || value === null || value === undefined) return t('diagnostics.missing');
    if (Array.isArray(value)) return value.length ? value.join('\n') : t('diagnostics.missing');
    if (typeof value === 'object') return JSON.stringify(value, null, 2);
    return String(value);
}

function renderDiagnosticRows(rows = []) {
    return rows.map(([label, value, state]) => {
        const statusClass = state === 'warn' ? 'diag-warn' : (state === 'ok' ? 'diag-ok' : '');
        return `<div class="diag-row ${statusClass}">
            <div class="diag-label">${escapeHtml(label)}</div>
            <pre class="diag-value">${escapeHtml(formatDiagnosticValue(value))}</pre>
        </div>`;
    }).join('');
}

function buildDiagnosticsSummary(data = {}) {
    return [
        `Visual Agent ${data.app?.version || 'dev'} (${data.generatedAt || ''})`,
        `${t('diagnostics.pid')}: ${data.app?.pid || ''}`,
        `${t('diagnostics.node')}: ${data.app?.node || ''}`,
        `${t('diagnostics.httpPort')}: ${data.ports?.http?.owner || (t('diagnostics.notListening'))}`,
        `${t('diagnostics.remotePort')}: ${data.ports?.remote?.owner || (t('diagnostics.notListening'))}`,
        `${t('diagnostics.llm')}: ${data.llm?.provider || ''} / ${data.llm?.modelName || data.llm?.model || ''} / ${t('diagnostics.available')}=${Boolean(data.llm?.available)} / ${t('diagnostics.modelReady')}=${Boolean(data.llm?.modelReady)}`,
        `${t('diagnostics.browser')}: ${t('diagnostics.playwrightModule')}=${Boolean(data.browser?.playwrightModuleAvailable)} / ${t('diagnostics.chromiumRuntime')}=${Boolean(data.browser?.browserAvailable)} / ${t('diagnostics.executable')}=${data.browser?.browserExecutable || ''}`,
        `${t('diagnostics.appData')}: ${data.paths?.appData || ''}`,
        `${t('diagnostics.tasks')}: ${data.data?.taskCount ?? ''}, ${t('diagnostics.sops')}: ${data.data?.sopCount ?? ''}, ${t('diagnostics.skills')}: ${data.data?.skillCount ?? ''}`,
    ].join('\n');
}

async function copyDiagnosticsSummary(data = {}) {
    const summary = buildDiagnosticsSummary(data);
    try {
        await navigator.clipboard.writeText(summary);
        addUILog(t('diagnostics.copied'), 'success');
    } catch {
        const textarea = document.createElement('textarea');
        textarea.value = summary;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        textarea.remove();
        addUILog(t('diagnostics.copied'), 'success');
    }
}

function renderDiagnosticsModal(request) {
    if (!modalTitle || !modalBody) return;
    modalTitle.textContent = t('diagnostics.title');
    if (request.status === 'failed') {
        modalBody.innerHTML = `<p class="diag-warn">${escapeHtml(t('diagnostics.failed', { error: request.error }))}</p>`;
        return;
    }
    if (request.status !== 'ready') {
        modalBody.innerHTML = `<p>${escapeHtml(t('diagnostics.loading'))}</p>`;
        return;
    }
    const data = request.data;
    const browserOk = Boolean(data.browser?.playwrightModuleAvailable && data.browser?.browserAvailable);
    const llmOk = Boolean(data.llm?.available && data.llm?.modelReady);
    const portOk = Boolean(data.ports?.http?.ownedByCurrentProcess && data.ports?.remote?.ownedByCurrentProcess);
    const debugLines = Array.isArray(data.debugLog?.lines) ? data.debugLog.lines : [];
    modalBody.innerHTML = `
        <div class="diagnostics-actions">
            <button class="btn-secondary" id="btnCopyDiagnostics">${escapeHtml(t('diagnostics.copy'))}</button>
        </div>
        <div class="diagnostics-section">
            <h4>${escapeHtml(t('diagnostics.app'))}</h4>
            ${renderDiagnosticRows([
                [t('diagnostics.version'), data.app?.version || 'dev', 'ok'],
                [t('diagnostics.pid'), data.app?.pid || '', 'ok'],
                [t('diagnostics.node'), data.app?.node || '', 'ok'],
                [t('diagnostics.platform'), data.app?.platform || '', 'ok'],
                [t('diagnostics.executable'), data.app?.executable || '', 'ok'],
            ])}
        </div>
        <div class="diagnostics-section">
            <h4>${escapeHtml(t('diagnostics.ports'))}</h4>
            ${renderDiagnosticRows([
                [t('diagnostics.httpPort'), data.ports?.http?.owner || t('diagnostics.notListening'), portOk ? 'ok' : 'warn'],
                [t('diagnostics.remotePort'), data.ports?.remote?.owner || t('diagnostics.notListening'), portOk ? 'ok' : 'warn'],
            ])}
        </div>
        <div class="diagnostics-section">
            <h4>${escapeHtml(t('diagnostics.llm'))}</h4>
            ${renderDiagnosticRows([
                [t('diagnostics.provider'), data.llm?.provider || '', 'ok'],
                [t('diagnostics.baseUrl'), data.llm?.baseUrl || '', 'ok'],
                [t('diagnostics.model'), data.llm?.modelName || data.llm?.model || '', llmOk ? 'ok' : 'warn'],
                [t('diagnostics.available'), Boolean(data.llm?.available), llmOk ? 'ok' : 'warn'],
                [t('diagnostics.modelReady'), Boolean(data.llm?.modelReady), llmOk ? 'ok' : 'warn'],
                [t('diagnostics.error'), data.llm?.error || '', data.llm?.error ? 'warn' : 'ok'],
            ])}
        </div>
        <div class="diagnostics-section">
            <h4>${escapeHtml(t('diagnostics.browser'))}</h4>
            ${renderDiagnosticRows([
                [t('diagnostics.playwrightModule'), Boolean(data.browser?.playwrightModuleAvailable), data.browser?.playwrightModuleAvailable ? 'ok' : 'warn'],
                [t('diagnostics.chromiumRuntime'), Boolean(data.browser?.browserAvailable), browserOk ? 'ok' : 'warn'],
                [t('diagnostics.executable'), data.browser?.browserExecutable || '', browserOk ? 'ok' : 'warn'],
                [t('diagnostics.searchPaths'), data.browser?.searchPaths || [], 'ok'],
                [t('diagnostics.installSop'), data.browser?.installSopId || '', 'ok'],
            ])}
        </div>
        <div class="diagnostics-section">
            <h4>${escapeHtml(t('diagnostics.data'))}</h4>
            ${renderDiagnosticRows([
                [t('diagnostics.appData'), data.paths?.appData || '', 'ok'],
                [t('diagnostics.tasks'), `${data.data?.taskCount || 0} (${data.data?.pendingTaskCount || 0} ${t('diagnostics.pending')}, ${data.data?.runningTaskCount || 0} ${t('diagnostics.running')})`, 'ok'],
                [t('diagnostics.sops'), data.data?.sopCount || 0, 'ok'],
                [t('diagnostics.skills'), data.data?.skillCount || 0, 'ok'],
                [t('diagnostics.debugLog'), data.paths?.debugLog || '', 'ok'],
            ])}
        </div>
        <div class="diagnostics-section">
            <h4>${escapeHtml(t('diagnostics.debugLog'))}</h4>
            <pre class="diag-log">${escapeHtml(debugLines.join('\n') || t('diagnostics.empty'))}</pre>
        </div>
    `;
    document.getElementById('btnCopyDiagnostics')?.addEventListener('click', () => copyDiagnosticsSummary(data));
}

async function openDiagnosticsModal() {
    if (!modalOverlay || !modalTitle || !modalBody) return;
    const request = { type: 'diagnostics', status: 'loading' };
    activeDetailModal = request;
    renderDiagnosticsModal(request);
    modalOverlay.classList.add('visible');
    try {
        const data = await api('/api/diagnostics');
        if (activeDetailModal !== request) return;
        if (!data.success) throw new Error(data.error || 'unknown error');
        request.data = data;
        request.status = 'ready';
        renderDiagnosticsModal(request);
    } catch (error) {
        if (activeDetailModal !== request) return;
        request.error = error instanceof Error ? error.message : String(error);
        request.status = 'failed';
        renderDiagnosticsModal(request);
    }
}

function expandLog() {
    if (isLogCollapsed) {
        isLogCollapsed = false;
        logPanel.classList.remove('collapsed');
        if (btnToggleLog) btnToggleLog.textContent = t('buttons.collapse');
        if (activeBottomTab === 'exps') loadExps();
    }
}

function isExpsPanelVisible() {
    return activeBottomTab === 'exps' && !isLogCollapsed;
}

function switchBottomTab(tabId) {
    activeBottomTab = tabId === 'exps' ? 'exps' : 'logs';
    $$('.tab-row .tab[data-bottom-tab]').forEach((tab) => {
        tab.classList.toggle('active', tab.dataset.bottomTab === activeBottomTab);
    });
    logBody?.classList.toggle('active', activeBottomTab === 'logs');
    expsBody?.classList.toggle('active', activeBottomTab === 'exps');
    if (activeBottomTab === 'exps') {
        renderExps();
        loadExps();
    }
}

function buildExpsRenderSignature() {
    return [
        currentLocale,
        expSearchQuery,
        expSopFilter,
        JSON.stringify(Array.isArray(expsEntries) ? expsEntries : []),
    ].join('\n');
}

function renderExps() {
    if (!expEntries) return;
    // 每 2 秒輪詢都會呼叫；內容未變就跳過，避免重繪清掉選取範圍與 hover 狀態。
    const signature = buildExpsRenderSignature();
    if (signature === lastExpsRenderSignature) return;
    lastExpsRenderSignature = signature;
    expEntries.innerHTML = '';

    const filtered = (Array.isArray(expsEntries) ? expsEntries : []).filter((entry) => {
        const text = `${entry.title || ''} ${entry.content || ''} ${entry.sopId || ''}`.toLowerCase();
        const matchSearch = !expSearchQuery || text.includes(expSearchQuery);
        const matchSop = !expSopFilter || (entry.sopId || '') === expSopFilter;
        return matchSearch && matchSop;
    });

    if (expSopFilterSelect) {
        const sopIds = [...new Set((expsEntries || []).map((entry) => entry.sopId).filter(Boolean))].sort();
        expSopFilterSelect.innerHTML = '';
        const allOption = document.createElement('option');
        allOption.value = '';
        allOption.textContent = t('exps.filter_all_sops', { default: 'All SOPs' });
        expSopFilterSelect.appendChild(allOption);
        sopIds.forEach((sopId) => {
            const option = document.createElement('option');
            option.value = sopId;
            option.textContent = sopId;
            expSopFilterSelect.appendChild(option);
        });
        if (!sopIds.includes(expSopFilter)) {
            expSopFilter = '';
        }
        expSopFilterSelect.value = expSopFilter;
    }

    if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'log-empty';
        const emptyText = expsEntries.length
            ? t('exps.no_match', { default: 'No matching experiences found.' })
            : t('exps.no_data', { default: 'No installation experiences yet...' });
        empty.textContent = emptyText;
        expEntries.appendChild(empty);
        return;
    }

    // Sort by updatedAt descending (newest first)
    const sorted = [...filtered].sort((a, b) => {
        const timeA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const timeB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return timeB - timeA;
    });

    sorted.forEach((entry) => {
        const card = document.createElement('article');
        card.className = 'exp-card';
        const htmlContent = renderMarkdown(entry.content || '');
        const updatedAt = entry.updatedAt
            ? new Date(entry.updatedAt).toLocaleString(currentLocale === 'en-US' ? 'en-US' : 'zh-TW', { hour12: false })
            : '';

        card.innerHTML = `
            <div class="exp-card-header">
              <div class="exp-card-title">${escapeHtml(entry.title || entry.fileName || t('exps.unnamed', { default: 'Unnamed Experience' }))}</div>
              <div class="exp-card-meta">${escapeHtml(entry.sopId || 'dynamic')}<br>${escapeHtml(updatedAt)}</div>
            </div>
            <div class="exp-card-body">${htmlContent}</div>
        `;
        card.addEventListener('click', () => showExpDetail(entry));
        expEntries.appendChild(card);
    });
}

async function loadExps() {
    const data = await api('/api/exps');
    if (data.success) {
        expsEntries = Array.isArray(data.entries) ? data.entries : [];
        renderExps();
    }
}

function exportExps() {
    if (!expsEntries || expsEntries.length === 0) {
        addUILog(`ℹ️ ${t('exps.noExpsToExport')}`, 'info');
        return;
    }
    const md = expsEntries.map(e => {
        const ts = e.updatedAt ? new Date(e.updatedAt).toLocaleString(currentLocale === 'en-US' ? 'en-US' : 'zh-TW', { hour12: false }) : '';
        return `# ${e.title || e.fileName || t('exps.unnamed')}\n> SOP: ${e.sopId || 'dynamic'} | ${ts}\n\n${e.content || ''}\n\n---`;
    }).join('\n\n');
    api('/api/exps/export-file', {
        method: 'POST',
        body: { markdown: md }
    }).then((data) => {
        if (data.success) {
            addUILog(`✅ ${t('exps.exportSuccess', { fileName: data.fileName || data.filePath })}`, 'success');
            return;
        }

        if (data.cancelled) {
            addUILog(`ℹ️ ${t('exps.exportCancelled')}`, 'info');
            return;
        }

        const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `visual-agent-exps-${new Date().toISOString().slice(0, 10)}.md`;
        a.click();
        URL.revokeObjectURL(url);
        addUILog(`⚠️ ${t('exps.exportFallback', { error: data.error || 'Unknown error' })}`, 'warn');
    });
}

function showExpDetail(entry) {
    modalTitle.textContent = entry.title || entry.fileName || t('exps.detailsTitle');
    const htmlContent = renderMarkdown(entry.content || '');
    const updatedAt = entry.updatedAt
        ? new Date(entry.updatedAt).toLocaleString(currentLocale === 'en-US' ? 'en-US' : 'zh-TW', { hour12: false })
        : '';
    modalBody.innerHTML = `
        <div class="task-detail-row">
          <span class="task-detail-label">SOP</span>
          <span class="task-detail-value">${escapeHtml(entry.sopId || 'dynamic')}</span>
        </div>
        <div class="task-detail-row">
          <span class="task-detail-label">${escapeHtml(t('exps.detailSource'))}</span>
          <span class="task-detail-value">${escapeHtml(entry.fileName || '')}</span>
        </div>
        <div class="task-detail-row">
          <span class="task-detail-label">${escapeHtml(t('exps.detailUpdatedAt'))}</span>
          <span class="task-detail-value">${escapeHtml(updatedAt)}</span>
        </div>
        <div style="margin-top:12px" class="exp-detail-content">${htmlContent}</div>
    `;
    activeDetailModal = { type: 'exp', entry };
    modalOverlay.classList.add('visible');
}

// ════════════════════════════════════════════════════════
//  TASK MODAL
// ════════════════════════════════════════════════════════
async function fetchTaskDetail(taskId) {
    if (!taskId) return null;
    const data = await api(`/api/task/${encodeURIComponent(taskId)}/status`);
    return data?.success && data.task ? data.task : null;
}

function renderTaskModalBody(task) {
    modalTitle.textContent = task.title;
    const detailLogs = Array.isArray(task.logs) ? task.logs.filter(l => l !== null && l !== undefined) : [];
    modalBody.innerHTML = `
        <div class="task-detail-row">
          <span class="task-detail-label">${escapeHtml(t('task.detailStatus'))}</span>
          <span class="task-detail-value task-status" data-status="${escapeHtml(task.status || '')}">${escapeHtml(localizeStatus(task.status))}</span>
        </div>
        <div class="task-detail-row">
          <span class="task-detail-label">${escapeHtml(t('task.detailCategory'))}</span>
          <span class="task-detail-value">${escapeHtml(task.category ? localizeCategory(task.category) : '—')}</span>
        </div>
        <div class="task-detail-row">
          <span class="task-detail-label">${escapeHtml(t('task.detailAction'))}</span>
          <span class="task-detail-value">${escapeHtml(getActionLabel(getDisplayAction(task.title, task.action || 'install')))}</span>
        </div>
        <div class="task-detail-row">
          <span class="task-detail-label">${escapeHtml(t('task.detailSopId'))}</span>
          <span class="task-detail-value" style="font-family:var(--font-mono);font-size:11px">${escapeHtml(task.skillId || t('task.detailNoSop'))}</span>
        </div>
        <div class="task-detail-row">
          <span class="task-detail-label">${escapeHtml(t('task.detailCreatedAt'))}</span>
          <span class="task-detail-value">${escapeHtml(task.createdAt ? new Date(task.createdAt).toLocaleString(currentLocale === 'en-US' ? 'en-US' : 'zh-TW') : '—')}</span>
        </div>
        ${detailLogs.length ? `
          <div style="margin-top:10px;font-size:11px;font-weight:600;color:var(--text-secondary);text-transform:uppercase;letter-spacing:0.06em;">${escapeHtml(t('task.detailLogs'))}</div>
          <div class="task-log-list">
            ${detailLogs.map(l => `<div class="task-log-item log-entry ${escapeHtml(typeof l === 'object' ? l.level || 'info' : 'info')}" style="font-family:var(--font-mono);font-size:10px;padding:2px 6px">${escapeHtml(typeof l === 'object' ? l.message || l : l)}</div>`).join('')}
          </div>` : ''}
    `;
}

async function showTaskModal(task) {
    const request = { type: 'task-pending', task };
    activeDetailModal = request;
    // 清單輪詢已省略 logs，開啟詳情時再抓完整任務補上執行記錄。
    const detail = task.logs?.length ? null : await fetchTaskDetail(task.id);
    if (activeDetailModal !== request) return;
    const fullTask = detail || task;
    activeDetailModal = { type: 'task', task: fullTask };
    renderTaskModalBody(fullTask);
    modalOverlay.classList.add('visible');
}

function refreshActiveDetailModal() {
    if (!activeDetailModal || !modalOverlay.classList.contains('visible')) return;
    if (activeDetailModal.type === 'task') {
        renderTaskModalBody(activeDetailModal.task);
    } else if (activeDetailModal.type === 'exp') {
        showExpDetail(activeDetailModal.entry);
    } else if (activeDetailModal.type === 'diagnostics') {
        renderDiagnosticsModal(activeDetailModal);
    }
}

function closeSharedModal() {
    activeDetailModal = null;
    modalOverlay.classList.remove('visible');
}

// ════════════════════════════════════════════════════════
//  THEME
// ════════════════════════════════════════════════════════
function applyTheme(theme) {
    const isLight = theme === 'light';
    if (isLight) document.documentElement.classList.add('theme-light');
    else document.documentElement.classList.remove('theme-light');

    // 更新圖示：暗色時顯示太陽，亮色時顯示月亮
    if (btnTheme) {
        if (isLight) {
            btnTheme.innerHTML = `
                <svg viewBox="0 0 20 20" fill="currentColor" width="14" height="14">
                    <path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z" />
                </svg>`;
            btnTheme.title = currentLocale === 'en-US' ? 'Switch to Dark Mode' : '切換至深色模式';
        } else {
            btnTheme.innerHTML = `
                <svg viewBox="0 0 20 20" fill="currentColor" width="14" height="14">
                    <path fill-rule="evenodd" d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4.243 3.05a1 1 0 010 1.414l-.707.707a1 1 0 01-1.414-1.414l.707-.707a1 1 0 011.414 0zM17 10a1 1 0 01-1 1h-1a1 1 0 110-2h1a1 1 0 011 1zM14.243 14.95a1 1 0 01-1.414 0l-.707-.707a1 1 0 111.414-1.414l.707.707a1 1 0 010 1.414zM10 18a1 1 0 01-1-1v-1a1 1 0 112 0v1a1 1 0 01-1 1zm-4.243-3.05a1 1 0 010-1.414l.707-.707a1 1 0 111.414 1.414l-.707.707a1 1 0 01-1.414 0zM3 10a1 1 0 011-1h1a1 1 0 110 2H4a1 1 0 01-1-1zm3.05-4.243a1 1 0 011.414 0l.707.707a1 1 0 01-1.414 1.414l-.707-.707a1 1 0 010-1.414zM10 6a4 4 0 100 8 4 4 0 000-8z" clip-rule="evenodd" />
                </svg>`;
            btnTheme.title = currentLocale === 'en-US' ? 'Switch to Light Mode' : '切換至淺色模式';
        }
    }

    localStorage.setItem('theme', theme);
}

function cycleTheme() {
    const current = localStorage.getItem('theme') || 'dark';
    applyTheme(current === 'dark' ? 'light' : 'dark');
}

// ════════════════════════════════════════════════════════
//  EXPORT / IMPORT
// ════════════════════════════════════════════════════════
function exportTasks() {
    api('/api/todo/export-file', { method: 'POST' }).then(async (data) => {
        if (data.success) {
            addUILog('✅ ' + t('tasks.exportSuccess', { fileName: data.fileName || data.filePath }), 'success');
            appendChatBubble('ai', '✅ ' + t('tasks.exportSuccessChat'));
            return;
        }

        if (data.cancelled) {
            addUILog(`ℹ️ ${t('task.exportCancelled')}`, 'info');
            return;
        }

        // fallback: 原生另存失敗時改抓完整匯出 payload；前端 todoList 已不含 logs，直接序列化會遺失執行記錄。
        const exported = await api('/api/todo/export');
        if (!Array.isArray(exported?.tasks)) {
            addUILog(`❌ ${t('tasks.exportFailed', { error: exported?.error || data.error || 'Unknown error' })}`, 'error');
            return;
        }
        const json = JSON.stringify(exported, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `visual-agent-tasks-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        addUILog(`⚠️ ${t('tasks.exportFallback', { error: data.error || 'Unknown error' })}`, 'warn');
    });
}

function importTasks(file) {
    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const parsed = JSON.parse(e.target.result);
            // 匯出檔是 { exportedAt, agentVersion, tasks }；舊版瀏覽器 fallback 下載則是純陣列。
            const tasks = Array.isArray(parsed) ? parsed : parsed?.tasks;
            const data = await api('/api/todo/import', { method: 'POST', body: { tasks } });
            if (data.success) {
                applyTodoListSnapshot(data.todoList);
                addUILog('✅ ' + t('tasks.importSuccess'), 'success');
                return;
            }
            addUILog(`❌ ${t('tasks.importFailed')}${data.error ? `: ${data.error}` : ''}`, 'error');
        } catch (err) { addUILog(`❌ ${t('tasks.importFailed')}${err?.message ? `: ${err.message}` : ''}`, 'error'); }
    };
    reader.onerror = () => {
        addUILog(`❌ ${t('tasks.importReadFailed', { error: reader.error?.message || 'Unknown error' })}`, 'error');
    };
    reader.readAsText(file);
}

// ════════════════════════════════════════════════════════
//  SPEECH RECOGNITION
// ════════════════════════════════════════════════════════
function setupSpeechRecognition() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    recognition = new SR();
    recognition.lang = 'zh-TW';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (e) => {
        const transcript = e.results[0][0].transcript;
        const start = chatInput.selectionStart;
        const end = chatInput.selectionEnd;
        const text = chatInput.value;
        const before = text.substring(0, start);
        const after = text.substring(end);

        chatInput.value = before + transcript + after;

        // Move cursor to the end of the newly inserted text
        const newCursorPos = start + transcript.length;
        chatInput.setSelectionRange(newCursorPos, newCursorPos);
        chatInput.focus();

        stopRecording();
    };
    recognition.onend = () => stopRecording();
    recognition.onerror = () => stopRecording();
}

function startRecording() {
    if (!recognition) return;
    isRecording = true;
    btnMic?.classList.add('recording');
    recognition.start();
}
function stopRecording() {
    isRecording = false;
    btnMic?.classList.remove('recording');
    try { recognition?.stop(); } catch { }
}

// ════════════════════════════════════════════════════════
//  RESIZABLE PANELS (VS Code style)
// ════════════════════════════════════════════════════════
function setupResizers() {
    setupHorizontalResizer(
        'sidebarResizer',
        () => sidebar.offsetWidth,
        (w) => { sidebar.style.width = w + 'px'; saveLayout(); if (activeTab === 'chalkboard') resizeChalkboardCanvas(); },
        120, 500
    );

    // Chat column resizer (right edge): insert a resizer before chat-col
    const chatResizer = document.createElement('div');
    chatResizer.id = 'chatResizer';
    chatResizer.className = 'resize-handle';
    chatCol.parentNode.insertBefore(chatResizer, chatCol);

    setupHorizontalResizer(
        'chatResizer',
        () => chatCol.offsetWidth,
        (w) => { chatCol.style.width = w + 'px'; saveLayout(); if (activeTab === 'chalkboard') resizeChalkboardCanvas(); },
        220, () => getChatMaxWidth(),
        true // inverted (drag left = wider)
    );

    // Log panel vertical resizer
    const logResizer = document.createElement('div');
    logResizer.id = 'logResizer';
    logResizer.style.cssText = 'height:4px;cursor:row-resize;background:transparent;flex-shrink:0;transition:background 150ms ease;';
    logResizer.addEventListener('mouseenter', () => { logResizer.style.background = 'var(--accent-indigo)'; });
    logResizer.addEventListener('mouseleave', () => { logResizer.style.background = 'transparent'; });
    logPanel.parentNode.insertBefore(logResizer, logPanel);

    setupVerticalResizer(
        logResizer,
        () => logPanel.offsetHeight,
        (h) => { logPanel.style.minHeight = h + 'px'; logPanel.style.maxHeight = h + 'px'; saveLayout(); if (activeTab === 'chalkboard') resizeChalkboardCanvas(); },
        60, 400,
        true // dragging up = taller
    );
}

function setupHorizontalResizer(id, getSize, setSize, min, max, inverted = false) {
    const el = document.getElementById(id);
    if (!el) return;
    let startX, startW;

    el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        startX = e.clientX;
        startW = getSize();
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';

        const onMove = (e) => {
            const dx = inverted ? startX - e.clientX : e.clientX - startX;
            const maxWidth = typeof max === 'function' ? max() : max;
            const newW = Math.max(min, Math.min(maxWidth, startW + dx));
            setSize(newW);
        };
        const onUp = () => {
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
    });
}

function setupVerticalResizer(el, getSize, setSize, min, max, inverted = false) {
    let startY, startH;

    el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        startY = e.clientY;
        startH = getSize();
        document.body.style.cursor = 'row-resize';
        document.body.style.userSelect = 'none';

        const onMove = (e) => {
            const dy = inverted ? startY - e.clientY : e.clientY - startY;
            const newH = Math.max(min, Math.min(max, startH + dy));
            setSize(newH);
        };
        const onUp = () => {
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
    });
}

// ── Layout persistence ─────────────────────────────────
function saveLayout() {
    localStorage.setItem('layout', JSON.stringify({
        sidebarW: sidebar.offsetWidth,
        chatW: chatCol.offsetWidth,
        logH: logPanel.offsetHeight,
    }));
}

function restoreLayout() {
    try {
        const saved = JSON.parse(localStorage.getItem('layout') || '{}');
        if (saved.sidebarW) sidebar.style.width = saved.sidebarW + 'px';
        if (saved.chatW) chatCol.style.width = Math.min(saved.chatW, getChatMaxWidth()) + 'px';
        if (saved.logH) {
            logPanel.style.minHeight = saved.logH + 'px';
            logPanel.style.maxHeight = saved.logH + 'px';
        }
    } catch { }
}

// ════════════════════════════════════════════════════════
//  EVENT LISTENERS
// ════════════════════════════════════════════════════════
function setupEventListeners() {
    chatModeTabs?.addEventListener('click', (e) => {
        const closeBtn = e.target.closest('[data-local-close-id]');
        if (closeBtn) {
            removeLocalChatSession(closeBtn.dataset.localCloseId || '');
            return;
        }
        const btn = e.target.closest('.chat-mode-tab');
        if (!btn) return;
        if (btn.dataset.chatMode === 'local') {
            const nextSessionId = String(btn.dataset.localSessionId || '').trim();
            if (nextSessionId && selectedLocalChatSessionId !== nextSessionId) {
                selectedLocalChatSessionId = nextSessionId;
                saveLocalChatSessions();
                renderLocalSessionControls();
                renderLocalChatMessages();
            }
            switchChatMode('local');
            return;
        }
        switchChatMode(btn.dataset.chatMode);
    });
    // Send chat
    btnSend?.addEventListener('click', sendChat);
    chatInput?.addEventListener('keydown', (e) => {
        if (mentionMenu?.classList.contains('visible')) {
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                activeMentionIndex = Math.min(activeMentionIndex + 1, mentionCandidates.length - 1);
                updateMentionMenu();
                return;
            }
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                activeMentionIndex = Math.max(activeMentionIndex - 1, 0);
                updateMentionMenu();
                return;
            }
            if (e.key === 'Enter' && mentionCandidates[activeMentionIndex]) {
                e.preventDefault();
                insertMention(mentionCandidates[activeMentionIndex].name);
                return;
            }
            if (e.key === 'Escape') {
                hideMentionMenu();
                return;
            }
        }
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
    });
    // Auto-resize textarea
    chatInput?.addEventListener('input', () => {
        chatInput.style.height = '';
        chatInput.style.height = Math.min(chatInput.scrollHeight, 120) + 'px';
        activeMentionIndex = 0;
        updateMentionMenu();
    });
    chatInput?.addEventListener('click', updateMentionMenu);
    chatInput?.addEventListener('blur', () => setTimeout(hideMentionMenu, 120));

    // Mic
    btnMic?.addEventListener('click', () => isRecording ? stopRecording() : startRecording());
    btnNewLocalSession?.addEventListener('click', () => {
        if (activeChatMode === 'remote') {
            remoteToolbarCollapsed = false;
            updateRemoteToolbarToggle();
            remoteHostInput?.focus();
            return;
        }
        const next = createLocalChatSession(`${t('chat.localSessionDefault')} ${localChatSessions.length + 1}`);
        localChatSessions.unshift(next);
        selectedLocalChatSessionId = next.id;
        saveLocalChatSessions();
        renderLocalSessionControls();
        renderLocalChatMessages();
        switchChatMode('local');
    });

    // Clear Chat
    btnClearChat?.addEventListener('click', clearChatMessages);
    btnRemoteConnect?.addEventListener('click', connectRemotePeer);
    btnSaveRemoteProfile?.addEventListener('click', saveRemoteProfile);
    btnShareScreen?.addEventListener('click', shareRemoteScreen);
    btnRemoteAttachFile?.addEventListener('click', () => remoteFileInput?.click());
    remoteFileInput?.addEventListener('change', async () => {
        const file = remoteFileInput.files?.[0] || null;
        remoteFileInput.value = '';
        await attachRemoteFile(file);
    });
    btnDisconnectRemote?.addEventListener('click', disconnectRemoteSession);
    btnRemoteToolbarToggle?.addEventListener('click', toggleRemoteToolbar);
    [remoteAgentNameInput, remoteUserNameInput].forEach((input) => {
        input?.addEventListener('input', () => syncRemoteProfileDirty(true));
    });
    remoteSessionSelect?.addEventListener('change', () => {
        selectedRemoteSessionId = remoteSessionSelect.value;
        localStorage.setItem('selected_remote_session_id', selectedRemoteSessionId || '');
        renderRemoteSessionControls();
        switchChatMode('remote');
    });
    remoteSendMode?.addEventListener('change', updateMentionMenu);
    btnAcceptRemoteRequest?.addEventListener('click', () => respondRemoteRequest(true));
    btnRejectRemoteRequest?.addEventListener('click', () => respondRemoteRequest(false));
    btnLang?.addEventListener('click', toggleLocale);

    // Sidebar Search
    recSearchInput?.addEventListener('input', (e) => {
        recSearchQuery = e.target.value.trim().toLowerCase();
        renderSidebarTab();
    });

    sidebarTabs?.addEventListener('click', (e) => {
        const tab = e.target.closest('.sidebar-tab');
        if (!tab) return;
        activeSidebarTab = tab.dataset.sidebarTab || 'recommend';
        syncSidebarTabUI();
    });

    window.addEventListener('resize', () => {
        const maxChatWidth = getChatMaxWidth();
        if (chatCol.offsetWidth > maxChatWidth) {
            chatCol.style.width = maxChatWidth + 'px';
            saveLayout();
        }
        if (chalkboardState.resizeFrame) cancelAnimationFrame(chalkboardState.resizeFrame);
        chalkboardState.resizeFrame = requestAnimationFrame(() => {
            resizeChalkboardCanvas();
            chalkboardState.resizeFrame = null;
        });
    });

    // Theme
    btnTheme?.addEventListener('click', cycleTheme);
    btnChalkAttach?.addEventListener('click', toggleChalkboardAttachment);
    btnExpsExport?.addEventListener('click', exportExps);
    syncChalkAttachButton();
    updateRemoteToolbarToggle();
    syncRemoteProfileDirty(false);

    // AI Provider 點擊打開設定
    llmStatus?.addEventListener('click', openProviderSettings);
    chatModelBadge?.addEventListener('click', toggleModelMenu);
    btnCloseProviderModal?.addEventListener('click', () => providerSettingsOverlay.classList.remove('visible'));
    providerSettingsOverlay?.addEventListener('click', (e) => { if (e.target === providerSettingsOverlay) providerSettingsOverlay.classList.remove('visible'); });
    btnCloseTextToolModal?.addEventListener('click', () => closeTextToolModal(false));
    btnCancelTextTool?.addEventListener('click', () => closeTextToolModal(false));
    btnApplyTextTool?.addEventListener('click', () => closeTextToolModal(true));
    textToolOverlay?.addEventListener('click', (e) => { if (e.target === textToolOverlay) closeTextToolModal(false); });
    textToolContent?.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            closeTextToolModal(true);
        }
    });
    btnTestProviderSettings?.addEventListener('click', testProviderSettings);
    btnSaveProviderSettings?.addEventListener('click', saveProviderSettings);

    // Layout Toggles
    btnToggleSidebar?.addEventListener('click', toggleSidebar);
    btnTogglePanel?.addEventListener('click', toggleLog);
    btnToggleChat?.addEventListener('click', toggleChat);
    updateLayoutButtons();

    // 初始化 Provider 下拉選單
    if (settingProvider) {
        const providerOptions = Object.keys(PROVIDER_DEFAULTS).map(p => `<option value="${p}">${getProviderDisplayLabel(p)}</option>`).join('');
        settingProvider.innerHTML = providerOptions;

        // 當切換 Provider 時，自動帶入預設 URL
        settingProvider.addEventListener('change', (e) => {
            const val = e.target.value;
            if (PROVIDER_DEFAULTS[val]) {
                settingBaseUrl.value = PROVIDER_DEFAULTS[val];
            }
            syncProviderAuthUI(val);
            onProviderChange(val);
        });

        // 當 URL 或 API Key 改變時，自動刷新模型清單 (Debounced)
        const debouncedRefresh = debounce(() => onProviderChange(settingProvider.value), 800);
        settingBaseUrl?.addEventListener('input', debouncedRefresh);
        settingApiKey?.addEventListener('input', debouncedRefresh);
        settingApiKey2?.addEventListener('input', debouncedRefresh);
        settingTokenUrl?.addEventListener('input', debouncedRefresh);
        settingClientId?.addEventListener('input', debouncedRefresh);
        settingClientSecret?.addEventListener('input', debouncedRefresh);
        settingScope?.addEventListener('input', debouncedRefresh);
        settingAudience?.addEventListener('input', debouncedRefresh);
        settingAuthType?.addEventListener('change', () => {
            syncProviderAuthUI(settingProvider.value);
            onProviderChange(settingProvider.value);
        });
        btnRefreshModels?.addEventListener('click', () => onProviderChange(settingProvider.value));
    }

    // Export / Import
    btnExport?.addEventListener('click', exportTasks);
    btnImport?.addEventListener('click', () => importFileInput?.click());
    importFileInput?.addEventListener('change', (e) => { if (e.target.files[0]) importTasks(e.target.files[0]); });

    // Toggle log
    btnToggleLog?.addEventListener('click', toggleLog);
    $$('.tab-row .tab[data-bottom-tab]').forEach((tab) => {
        tab.addEventListener('click', () => switchBottomTab(tab.dataset.bottomTab));
    });
    expSearchInput?.addEventListener('input', (e) => {
        expSearchQuery = String(e.target.value || '').trim().toLowerCase();
        renderExps();
    });
    expSopFilterSelect?.addEventListener('change', (e) => {
        expSopFilter = e.target.value || '';
        renderExps();
    });

    // Modal close
    btnCloseModal?.addEventListener('click', closeSharedModal);
    modalOverlay?.addEventListener('click', (e) => { if (e.target === modalOverlay) closeSharedModal(); });

    // Keyboard
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeSharedModal();
            closeTextToolModal(false);
        }
    });

    // Center Tabs
    $('#centerTabStrip')?.addEventListener('click', (e) => {
        const item = e.target.closest('.tab-item');
        if (!item) return;
        const tabId = item.dataset.tab;

        if (tabId === 'hardware') {
            updateHardwareStatus();
        }

        if (e.target.closest('.tab-close')) {
            e.stopPropagation();
            closeTab(tabId);
            return;
        }
        switchTab(tabId);
    });

    browserGoBtn?.addEventListener('click', () => browserNavigate(browserUrlInput?.value || ''));
    browserUrlInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            browserNavigate(browserUrlInput.value || '');
        }
    });
    browserBackBtn?.addEventListener('click', () => browserAction('back'));
    browserForwardBtn?.addEventListener('click', () => browserAction('forward'));
    browserReloadBtn?.addEventListener('click', () => browserAction('reload'));
    browserOpenExternalBtn?.addEventListener('click', () => {
        if (browserTabState.currentUrl) openExternalUrl(browserTabState.currentUrl);
    });

    // Menu Bar
    $('#menuFile')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const fd = document.getElementById('fileDropdown');
        if (!fd) return;
        const willOpen = fd.style.display !== 'block';
        closeFloatingMenus();
        fd.style.display = willOpen ? 'block' : 'none';
    });
    $('#menuView')?.addEventListener('click', toggleViewMenu);
    $('#menuHelp')?.addEventListener('click', toggleHelpMenu);
    switchBottomTab(activeBottomTab);
}

// ── Tab Management ─────────────────────────────────────
function switchTab(tabId) {
    if (tabId === 'browser' && !browserRuntimeReady) return;
    if (!openTabs.includes(tabId)) return;
    activeTab = tabId;

    // Update tabs UI
    $$('.tab-item').forEach(item => {
        item.classList.toggle('active', item.dataset.tab === tabId);
    });

    // Update content UI
    $$('.tab-content').forEach(content => {
        content.classList.toggle('active', content.id === `content-${tabId}`);
    });

    // 硬體監控：切換到該分頁時才啟動，切離則關閉
    if (tabId === 'hardware') {
        startHardwarePolling();
    } else {
        stopHardwarePolling();
    }

    if (tabId === 'chalkboard') {
        requestAnimationFrame(() => resizeChalkboardCanvas());
    }
    if (tabId === 'browser') {
        ensureBrowserSessionStarted().then((ok) => {
            if (!ok) return;
            refreshBrowserSnapshot();
            startBrowserSnapshotPolling();
        });
    } else {
        stopBrowserSnapshotPolling();
    }
}

function openTab(tabId) {
    if (tabId === 'browser' && !browserRuntimeReady) return;
    if (!openTabs.includes(tabId)) {
        openTabs.push(tabId);
        const tabEl = $(`#tab-${tabId}`);
        if (tabEl) tabEl.classList.remove('hidden');
    }
    switchTab(tabId);
}

function closeTab(tabId) {
    if (tabId === 'chalkboard') return; // Cannot close chalkboard

    openTabs = openTabs.filter(id => id !== tabId);
    const tabEl = $(`#tab-${tabId}`);
    if (tabEl) tabEl.classList.add('hidden');

    if (activeTab === tabId) {
        switchTab('chalkboard');
    }
    if (tabId === 'hardware') {
        stopHardwarePolling();
    }
    if (tabId === 'browser') {
        stopBrowserSnapshotPolling();
    }
}

// ── Menu helpers ────────────────────────────────────────
function closeFloatingMenus(exceptClass = '') {
    document.querySelectorAll('.view-dropdown, .help-dropdown').forEach((el) => {
        if (exceptClass && el.classList.contains(exceptClass)) return;
        el.remove();
    });
    const fileDropdown = document.getElementById('fileDropdown');
    if (fileDropdown && exceptClass !== 'file-dropdown') {
        fileDropdown.style.display = 'none';
    }
}

function placeFloatingMenu(menu, anchorEl) {
    document.body.appendChild(menu);
    const rect = (anchorEl || {}).getBoundingClientRect?.() || { bottom: 0, left: 0 };
    menu.style.top = `${rect.bottom}px`;
    menu.style.left = `${rect.left}px`;
    setTimeout(() => {
        const closer = (ev) => {
            if (!menu.contains(ev.target) && ev.target !== anchorEl && !anchorEl?.contains?.(ev.target)) {
                menu.remove();
                document.removeEventListener('click', closer);
            }
        };
        document.addEventListener('click', closer);
    }, 0);
}

// ── View Menu Logic ─────────────────────────────────────
function toggleViewMenu(e) {
    e?.stopPropagation?.();
    const existing = document.querySelector('.view-dropdown');
    if (existing) {
        existing.remove();
        return;
    }
    closeFloatingMenus();

    const menu = document.createElement('div');
    menu.className = 'view-dropdown menu-dropdown';

    const browserMenuLabel = browserRuntimeReady
        ? t('tabs.browser')
        : browserInstallQueued
            ? `${t('tabs.browser')}（${currentLocale === 'en-US' ? 'Added to task' : '已加入任務'}）`
            : `${t('tabs.browser')}（${currentLocale === 'en-US' ? 'install required' : '需安裝'}）`;
    const items = [
        { id: 'chalkboard', label: t('tabs.chalkboard'), icon: '🎨' },
        { id: 'hardware', label: t('tabs.hardware'), icon: '🌡️' },
        { id: 'browser', label: browserMenuLabel, icon: '🌐' },
        { id: 'todolist', label: t('tabs.todolist'), icon: '📋' }
    ];

    items.forEach(item => {
        const div = document.createElement('div');
        div.className = 'menu-dropdown-item';
        const isOpen = openTabs.includes(item.id);
        div.innerHTML = `
            <span>${item.icon} ${item.label}</span>
            <span style="font-size:10px; opacity:0.6">${isOpen ? t('ui.opened') : ''}</span>
        `;
        div.onclick = () => {
            if (item.id === 'browser' && !browserRuntimeReady) {
                runBrowserInstallWorkflow().finally(() => menu.remove());
                return;
            }
            openTab(item.id);
            menu.remove();
        };
        menu.appendChild(div);
    });

    placeFloatingMenu(menu, e.currentTarget || e.target);
}

// ── Help Menu Logic ─────────────────────────────────────
function toggleHelpMenu(e) {
    e?.stopPropagation?.();
    const existing = document.querySelector('.help-dropdown');
    if (existing) {
        existing.remove();
        return;
    }
    closeFloatingMenus();

    const menu = document.createElement('div');
    menu.className = 'help-dropdown menu-dropdown';

    const items = [
        {
            id: 'diagnostics',
            label: t('titlebar.diagnostics'),
            icon: '🩺',
            onClick: () => openDiagnosticsModal(),
        },
        {
            id: 'about',
            label: t('titlebar.about'),
            icon: 'ℹ️',
            onClick: () => openExternalUrl(GITHUB_REPO_URL),
        },
    ];

    items.forEach((item) => {
        const div = document.createElement('div');
        div.className = 'menu-dropdown-item';
        div.innerHTML = `<span>${item.icon} ${escapeHtml(item.label)}</span>`;
        div.onclick = () => {
            menu.remove();
            item.onClick();
        };
        menu.appendChild(div);
    });

    placeFloatingMenu(menu, e.currentTarget || e.target);
}

// ════════════════════════════════════════════════════════
//  UTIL
// ════════════════════════════════════════════════════════
/**
 * 開啟 AI 設定視窗
 */
async function openProviderSettings() {
    const data = await api('/api/llm/config');
    if (data.success) {
        settingProvider.value = data.provider || 'Ollama';
        settingBaseUrl.value = data.baseUrl || 'http://127.0.0.1:11434/v1';
        settingApiKey.value = data.apiKey || '';
        settingAuthType.value = data.authType || ((data.apiKey || '').trim() ? 'api_key' : 'none');
        settingApiKey2.value = data.apiKey || '';
        settingTokenUrl.value = data.authConfig?.tokenUrl || '';
        settingClientId.value = data.authConfig?.clientId || '';
        settingClientSecret.value = data.authConfig?.clientSecret || '';
        settingScope.value = data.authConfig?.scope || '';
        settingAudience.value = data.authConfig?.audience || '';
        if (settingVisionModelName) settingVisionModelName.value = data.visionModel || '';
        syncProviderAuthUI(settingProvider.value);

        // 切換 UI 狀態
        await onProviderChange(data.provider, data.model, data.visionModel || '');

        providerSettingsOverlay.classList.add('visible');
    }
}

/**
 * 當 Provider 改變時處理 Model 名稱欄位
 */
async function onProviderChange(provider, currentModel = '', currentVisionModel = '') {
    syncProviderAuthUI(provider);
    // 判斷哪些 Provider 支援模型下拉清單
    const supportList = ['Ollama', 'Ollama Cloud', 'NVIDIA NIM', 'LM Studio', 'Mistral', 'Together AI', 'Groq', 'OpenAI', 'DeepSeek'];

    // 如果沒帶 currentModel，嘗試抓取目前下拉選單的值（保留選取項）
    if (!currentModel && settingModelSelect.value) {
        currentModel = settingModelSelect.value;
    }
    if (!currentVisionModel) {
        const isVisionDropdown = settingVisionModelSelect?.style.display === 'block';
        currentVisionModel = isVisionDropdown ? (settingVisionModelSelect?.value || '') : (settingVisionModelName?.value.trim() || '');
    }

    const baseUrl = settingBaseUrl.value.trim();
    const authConfig = getAuthPayload();

    if (supportList.includes(provider)) {
        settingModelName.style.display = 'none';
        settingModelSelect.style.display = 'block';
        if (btnRefreshModels) btnRefreshModels.style.display = 'inline-block';

        // 抓取模型清單
        settingModelSelect.innerHTML = `<option value="">${currentLocale === "en-US" ? "Loading models..." : "正在載入模型清單..."}</option>`;
        try {
            // 切換為 POST 請求以支援帶有特殊符號的 API Key 並避免長 URL 問題
            const data = await api('/api/llm/models', {
                method: 'POST',
                body: { provider, baseUrl, authConfig }
            });

            if (data.success && data.models.length > 0) {
                settingModelSelect.innerHTML = data.models.map(m =>
                    `<option value="${escapeHtml(m.name)}" ${m.name === currentModel ? 'selected' : ''}>${escapeHtml(m.name)}</option>`
                ).join('');
                syncVisionModelInputs(true, currentVisionModel, data.models);
            } else {
                settingModelSelect.innerHTML = '<option value="">(無可用模型，請手動確認)</option>';
                // 若無清單，切換回手動輸入以防萬一
                settingModelName.style.display = 'block';
                settingModelSelect.style.display = 'none';
                settingModelName.value = currentModel;
                syncVisionModelInputs(false, currentVisionModel);
                if (btnRefreshModels) btnRefreshModels.style.display = 'none';
            }
        } catch (e) {
            settingModelSelect.innerHTML = `<option value="">(無法連線至 ${escapeHtml(provider)})</option>`;
            settingModelName.style.display = 'block';
            settingModelSelect.style.display = 'none';
            settingModelName.value = currentModel;
            syncVisionModelInputs(false, currentVisionModel);
            if (btnRefreshModels) btnRefreshModels.style.display = 'none';
        }
    } else {
        settingModelName.style.display = 'block';
        settingModelSelect.style.display = 'none';
        settingModelName.value = currentModel;
        syncVisionModelInputs(false, currentVisionModel);
        if (btnRefreshModels) btnRefreshModels.style.display = 'none';
    }
}

/**
 * 儲存 AI 設定
 */
async function saveProviderSettings() {
    const provider = settingProvider.value;
    const baseUrl = settingBaseUrl.value.trim();
    const authConfig = getAuthPayload();
    const isDropdown = (settingModelSelect.style.display === 'block');
    const model = isDropdown ? settingModelSelect.value : settingModelName.value.trim();
    const isVisionDropdown = (settingVisionModelSelect?.style.display === 'block');
    const visionModel = isVisionDropdown ? settingVisionModelSelect.value : settingVisionModelName.value.trim();

    if (!baseUrl) return alert(currentLocale === 'en-US' ? 'Please enter API Base URL' : '請輸入 API Base URL');
    if (authConfig.type === 'oauth_client_credentials' && (!authConfig.tokenUrl || !authConfig.clientId || !authConfig.clientSecret)) {
        return alert(currentLocale === 'en-US' ? 'OAuth mode: Please complete Token URL, Client ID, Client Secret' : 'OAuth 模式請完整填入 Token URL、Client ID、Client Secret');
    }

    const data = await api('/api/llm/config', {
        method: 'POST',
        body: { provider, baseUrl, authConfig, model, visionModel }
    });

    if (data.success) {
        providerSettingsOverlay.classList.remove('visible');
        addUILog('🚀 ' + t('settings.updated', { restarting: true }), 'success');

        // 立即更新 UI 上的模型名稱
        if (chatModelBadge && model) {
            chatModelBadge.textContent = model;
            chatModelBadge.style.display = 'inline-block';
            chatModelBadge.title = currentLocale === 'en-US' ? `Current model: ${model} (Click to switch)` : `當前模型: ${model} (點擊切換)`;
        }

        // 重新整理頁面以套用新設定
        setTimeout(() => location.reload(), 1000);
    } else {
        alert(t('settings.saveFailed', { error: data.error || 'Unknown error' }));
    }
}

async function testProviderSettings() {
    const provider = settingProvider.value;
    const baseUrl = settingBaseUrl.value.trim();
    const authConfig = getAuthPayload();
    const isDropdown = (settingModelSelect.style.display === 'block');
    const model = isDropdown ? settingModelSelect.value : settingModelName.value.trim();

    if (!baseUrl) return alert(currentLocale === 'en-US' ? 'Please enter API Base URL' : '請輸入 API Base URL');
    if (!model) return alert(currentLocale === 'en-US' ? 'Please enter or select model name' : '請先輸入或選擇模型名稱');
    if (authConfig.type === 'oauth_client_credentials' && (!authConfig.tokenUrl || !authConfig.clientId || !authConfig.clientSecret)) {
        return alert(currentLocale === 'en-US' ? 'OAuth mode: Please complete Token URL, Client ID, Client Secret' : 'OAuth 模式請完整填入 Token URL、Client ID、Client Secret');
    }

    btnTestProviderSettings.disabled = true;
    btnTestProviderSettings.textContent = currentLocale === 'en-US' ? 'Testing...' : '測試中...';

    const data = await api('/api/llm/test', {
        method: 'POST',
        body: { provider, baseUrl, authConfig, model }
    });

    btnTestProviderSettings.disabled = false;
    btnTestProviderSettings.textContent = currentLocale === 'en-US' ? 'Test Model' : '測試模型';

    if (data.success) {
        addUILog(currentLocale === 'en-US' ? `🧪 Model test successful: ${provider} / ${model}` : `🧪 模型測試成功：${provider} / ${model}`, 'success');
        alert(currentLocale === 'en-US' ? `Test successful\n\nProvider: ${provider}\nModel: ${model}\nReply: ${data.reply || 'OK'}` : `測試成功\n\nProvider: ${provider}\nModel: ${model}\nReply: ${data.reply || 'OK'}`);
    } else {
        addUILog(currentLocale === 'en-US' ? `🧪 Model test failed: ${provider} / ${model} - ${data.error || 'Unknown error'}` : `🧪 模型測試失敗：${provider} / ${model} - ${data.error || 'Unknown error'}`, 'error');
        alert(currentLocale === 'en-US' ? `Test failed\n\n${data.error || 'Unknown error'}` : `測試失敗\n\n${data.error || 'Unknown error'}`);
    }
}

function getChatMaxWidth() {
    const workspace = document.querySelector('.workspace');
    if (!workspace) return 600;
    return Math.max(220, Math.floor(workspace.clientWidth / 2));
}

function escapeHtml(str) {
    const text = (typeof str === 'string' || typeof str === 'number' || typeof str === 'boolean') ? String(str) : '';
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/\n/g, '<br>');
}

function stripAnsi(str) {
    if (!str) return '';
    return str.replace(/[\u001b\u009b][[()#;?]*(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d\/#&.:=?%@~]*)*|[a-zA-Z\d])/g, '');
}

/**
 * 佈局切換功能
 */
function updateLayoutButtons() {
    btnToggleSidebar?.classList.toggle('active', !isSidebarCollapsed);
    btnTogglePanel?.classList.toggle('active', !isLogCollapsed);
    btnToggleChat?.classList.toggle('active', !isChatCollapsed);
}

function toggleSidebar() {
    isSidebarCollapsed = !isSidebarCollapsed;
    sidebar.classList.toggle('collapsed', isSidebarCollapsed);
    $('#sidebarResizer')?.classList.toggle('hidden', isSidebarCollapsed);
    updateLayoutButtons();
    addUILog(isSidebarCollapsed ? '側邊欄已收起' : '側邊欄已展開', 'info');
}

function toggleLog() {
    isLogCollapsed = !isLogCollapsed;
    logPanel.classList.toggle('collapsed', isLogCollapsed);
    $('#logResizer')?.classList.toggle('hidden', isLogCollapsed);
    updateLayoutButtons();
    if (btnToggleLog) btnToggleLog.textContent = isLogCollapsed ? '展開 ▲' : '收起 ▼';
    if (!isLogCollapsed && activeBottomTab === 'exps') loadExps();
    addUILog(isLogCollapsed ? '日誌面板已收起' : '日誌面板已展開', 'info');
}

function toggleChat() {
    isChatCollapsed = !isChatCollapsed;
    chatCol.classList.toggle('collapsed', isChatCollapsed);
    $('#chatResizer')?.classList.toggle('hidden', isChatCollapsed);
    updateLayoutButtons();
    addUILog(isChatCollapsed ? '對話欄已收起' : '對話欄已展開', 'info');
}

function startHardwarePolling() {
    if (hardwareInterval) return;
    updateHardwareStatus(); // 立即執行一次
    hardwareInterval = setInterval(updateHardwareStatus, 5000);
    console.log('[System] Hardware polling started.');
}

function stopHardwarePolling() {
    if (hardwareInterval) {
        clearInterval(hardwareInterval);
        hardwareInterval = null;
        console.log('[System] Hardware polling stopped.');
    }
}

/**
 * 獲取並更新硬體狀態 UI
 */
async function updateHardwareStatus() {
    try {
        const data = await api('/api/system/health');
        if (data.success) {
            const h = data.health;
            const CIRCUMFERENCE = 251.2;

            const setGauge = (id, percent) => {
                const el = document.getElementById(`gauge-${id}`);
                const txt = document.getElementById(`hw-${id}-load`) || document.getElementById(`hw-${id}-usage`);
                if (el) {
                    const offset = CIRCUMFERENCE - (percent / 100) * CIRCUMFERENCE;
                    el.style.strokeDashoffset = offset;
                }
                if (txt) txt.textContent = `${percent}%`;
            };

            // CPU
            setGauge('cpu', h.cpu.load);
            if ($('#hw-cpu-model')) $('#hw-cpu-model').textContent = h.cpu.model;
            if ($('#hw-cpu-temp')) $('#hw-cpu-temp').textContent = h.cpu.temp ? `${h.cpu.temp}°C` : '';

            // GPU
            setGauge('gpu', h.gpu.load);
            if ($('#hw-gpu-name')) $('#hw-gpu-name').textContent = h.gpu.name || 'N/A';
            if ($('#hw-gpu-temp')) $('#hw-gpu-temp').textContent = h.gpu.temp ? `${h.gpu.temp}°C` : '';

            // RAM
            setGauge('ram', h.ram.usage);
            const ramTotalGB = Math.round(h.ram.total / 1024 / 1024 / 1024);
            const ramUsedGB = (h.ram.total - h.ram.free) / 1024 / 1024 / 1024;
            const ramText = currentLocale === 'en-US'
                ? `${ramUsedGB.toFixed(1)} GB of ${ramTotalGB} GB`
                : `${ramUsedGB.toFixed(1)} GB / ${ramTotalGB} GB`;
            if ($('#hw-ram-total')) $('#hw-ram-total').textContent = ramText;

            // Disk (以第一個硬碟為代表)
            if (h.disk.drives && h.disk.drives.length > 0) {
                const mainDisk = h.disk.drives[0];
                const diskGauge = document.getElementById('gauge-disk');
                const mainVolume = Array.isArray(h.disk.volumes) && h.disk.volumes.length > 0 ? h.disk.volumes[0] : null;

                // 健康 = 100%, 警告 = 50%, 危險 = 20%
                let healthScore = 100;
                if (mainDisk.health === 'Warning') healthScore = 50;
                if (mainDisk.health === 'Unhealthy' || h.disk.status === 'Warning') healthScore = 20;

                if (diskGauge) {
                    diskGauge.style.strokeDashoffset = CIRCUMFERENCE - (healthScore / 100) * CIRCUMFERENCE;
                    diskGauge.style.stroke = healthScore === 100 ? 'var(--accent-green)' : (healthScore === 50 ? 'orange' : 'var(--accent-red)');
                }
                if ($('#hw-disk-status')) $('#hw-disk-status').textContent = `${healthScore}%`;
                if ($('#hw-disk-name')) {
                    const freeLabel = currentLocale === 'en-US' ? 'free' : '可用';
                    $('#hw-disk-name').textContent = mainVolume
                        ? `S.M.A.R.T: ${mainDisk.name} | ${mainVolume.name} ${freeLabel} ${Math.round(mainVolume.free / 1024 / 1024 / 1024)}GB`
                        : `S.M.A.R.T: ${mainDisk.name}`;
                }
            }

            if ($('#hw-last-update')) {
                const now = new Date();
                $('#hw-last-update').textContent = `${t('hardware.lastUpdate')}: ${now.toLocaleTimeString()}`;
            }
        }
    } catch (e) {
        console.error('[System] Update hardware status failed:', e);
    }
}

// ── Start ──────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);

// Hotkeys
document.addEventListener('keydown', (e) => {
    // Ctrl+B: Toggle Sidebar
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyB') {
        e.preventDefault();
        toggleSidebar();
    }
    // Ctrl+J: Toggle Panel
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyJ') {
        e.preventDefault();
        toggleLog();
    }
    // Ctrl+Alt+B: Toggle Chat
    if (e.ctrlKey && e.altKey && e.code === 'KeyB') {
        e.preventDefault();
        toggleChat();
    }
});


document.addEventListener('click', (e) => {
    const fileMenu = document.getElementById('menuFile');
    const fileDropdown = document.getElementById('fileDropdown');
    const importFileInput = document.getElementById('importFileInput');
    const btnExport = document.getElementById('btnExport');
    if (fileDropdown && fileMenu) {
        if (!fileMenu.contains(e.target) && !fileDropdown.contains(e.target)) {
            fileDropdown.style.display = 'none';
        }
    }
});
