/**
 * 純函式集 — 自 server.js 抽出，供單元測試與跨模組複用。
 * 無 I/O、無 module 狀態依賴，可獨立 require（server.js 自啟、不可被 require 測試）。
 * 行為與原 server.js 內版本一致；修改時請以本檔為準並同步 server.js。
 */

function tokenizeForMatch(text = '') {
    return String(text || '')
        .toLowerCase()
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
        .split(/\s+/)
        .filter((token) => token.length >= 2);
}

const SEARCH_ALIAS_RULES = [
    [/檔案不見|檔案遺失|檔案消失|資料不見/, 'file missing recovery'],
    [/印表機|列印機/, 'printer print'],
    [/列印|打印/, 'printer print'],
    [/備份|備援/, 'backup'],
    [/還原|復原|救回|恢復/, 'restore recovery'],
    [/畫圖|繪圖|畫畫|插畫|繪畫/, 'drawing paint sketch'],
    [/瀏覽器/, 'browser web'],
    [/上網|網頁搜尋|搜尋資料/, 'web search research'],
    [/卸載|解除安裝|移除/, 'uninstall remove'],
    [/刪除/, 'delete remove'],
    [/試算表/, 'spreadsheet excel'],
    [/辦公室/, 'office'],
    [/公式/, 'formula formulas'],
    [/磁碟|硬碟/, 'disk drive storage'],
    [/空間不足/, 'space cleanup'],
];

function expandSearchAliases(text = '') {
    const usedAliases = new Set();
    return SEARCH_ALIAS_RULES.reduce((value, [pattern, aliases]) => (
        value.replace(pattern, (match) => {
            const freshAliases = aliases.split(' ').filter((alias) => {
                if (usedAliases.has(alias)) return false;
                usedAliases.add(alias);
                return true;
            });
            return freshAliases.length ? `${match} ${freshAliases.join(' ')} ` : match;
        })
    ), String(text || ''));
}

function scoreByTokenSet(tokenSet = new Set(), queryTokens = []) {
    if (!queryTokens.length) return 0;
    let score = 0;
    queryTokens.forEach((token) => {
        if (tokenSet.has(token)) {
            score += 3;
            return;
        }
        if (Array.from(tokenSet).some((item) => item.includes(token) || token.includes(item))) {
            score += 1;
        }
    });
    return score;
}

function escapeMarkdown(text = '') {
    return String(text)
        .replace(/\r/g, '')
        .replace(/\n/g, ' ')
        .replace(/\|/g, '\\|')
        .trim();
}

function redactSensitiveText(text = '') {
    let value = String(text || '');
    if (!value) return value;
    const rules = [
        {
            pattern: /\b(api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|token|bearer|password|passwd|pwd|secret|client[_-]?secret)\b\s*([:=])\s*("[^"]*"|'[^']*'|`[^`]*`|[^\s,;]+)/gi,
            replacer: (_, key, sep) => `${key}${sep} [REDACTED]`,
        },
        {
            pattern: /((?:--?|\/)(?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|bearer|password|passwd|pwd|secret|client[_-]?secret))\s+("[^"]*"|'[^']*'|`[^`]*`|[^\s,;]+)/gi,
            replacer: (_, key) => `${key} [REDACTED]`,
        },
        {
            pattern: /\b(Bearer)\s+[A-Za-z0-9._~+\/=-]{8,}\b/gi,
            replacer: '$1 [REDACTED]',
        },
        {
            pattern: /\b([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+):([^/\s@]+)@/gi,
            replacer: '$1[REDACTED]:[REDACTED]@',
        },
        {
            pattern: /\b[A-Za-z]:(\\[^<>:"|?*\r\n]+)+/g,
            replacer: '[PATH]',
        },
        {
            pattern: /(^|[\s(])\\\\[^\\\s]+\\[^ \r\n\t)]+/g,
            replacer: '$1[PATH]',
        },
        {
            pattern: /\b(cd[\s-]?key|license[\s-]?key|product[\s-]?key|serial(?:\s+number)?|activation[\s-]?key)\b([^\r\n]{0,24}?)([A-Z0-9]{4,}(?:-[A-Z0-9]{4,}){2,})/gi,
            replacer: (_, label, between) => `${label}${between}[REDACTED]`,
        },
    ];
    rules.forEach(({ pattern, replacer }) => {
        value = value.replace(pattern, replacer);
    });
    return value;
}

function compactMarkdownSnippet(content = '', maxChars = 620) {
    return String(content || '')
        .replace(/^#.*$/gm, '')
        .replace(/^```[\s\S]*?```/gm, '')
        .replace(/[*_`>#-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxChars);
}

function buildChatHistoryForRequest(history, hasChalkboardAttachment) {
    if (!hasChalkboardAttachment || !Array.isArray(history) || history.length === 0) {
        return Array.isArray(history) ? history : [];
    }


    const filtered = [];
    let skipAssistantReplyForImageTurn = false;
    history.forEach(entry => {
        const content = String(entry?.content || '');
        if (entry?.role === 'user' && content.includes('[User attached a Chalkboard sketch]')) {
            skipAssistantReplyForImageTurn = true;
            return;
        }


        if (skipAssistantReplyForImageTurn && entry?.role === 'assistant') {
            skipAssistantReplyForImageTurn = false;
            return;
        }


        filtered.push(entry);
    });
    return filtered;
}

function normalizeChalkboardAttachment(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const dataUrl = typeof raw.dataUrl === 'string' ? raw.dataUrl.trim() : '';
    const mimeType = typeof raw.mimeType === 'string' ? raw.mimeType.trim() : 'image/png';
    if (!dataUrl.startsWith('data:image/')) return null;
    // Avoid forwarding malformed or unexpectedly huge visual payloads to a model.
    if (dataUrl.length > 14 * 1024 * 1024) return null;
    return {
        dataUrl,
        mimeType,
        width: Number(raw.width) || 0,
        height: Number(raw.height) || 0
    };
}

function getTaskDurationText(task) {
    if (!task?.createdAt || !task?.completedAt) return 'N/A';
    const start = new Date(task.createdAt).getTime();
    const end = new Date(task.completedAt).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 'N/A';
    const seconds = Math.max(1, Math.round((end - start) / 1000));
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    const remainSeconds = seconds % 60;
    return remainSeconds ? `${minutes}m ${remainSeconds}s` : `${minutes}m`;
}

function pickExperienceHighlights(task) {
    const sourceLogs = Array.isArray(task?.logs) ? task.logs : [];
    const interesting = [];
    const seen = new Set();
    sourceLogs.forEach(log => {
        const level = String(log?.level || '').toLowerCase();
        const message = redactSensitiveText(escapeMarkdown(log?.message || ''));
        if (!message) return;
        const isInterestingLevel = ['error', 'warn', 'success', 'ui'].includes(level);
        const hasSignalWord = /(失敗|錯誤|成功|完成|略過|跳過|uac|權限|denied|timeout|下載|安裝|verify|驗證|修復|retry|重試|already|exists)/i.test(message);
        if (!isInterestingLevel && !hasSignalWord) return;
        const dedupeKey = `${level}:${message}`;
        if (seen.has(dedupeKey)) return;
        seen.add(dedupeKey);
        interesting.push(message);
    });
    return interesting.slice(-6);
}

function buildExperienceAdvice(task, highlights) {
    const text = highlights.join('\n').toLowerCase();
    if (task.status === 'success') {
        return 'This run can be reused as the main reference for the next similar setup. Verify version, source, and permissions before repeating it.';
    }


    if (task.status === 'skipped') {
        return 'The target already appeared to exist. Run the check phase first next time to avoid duplicate installation or unnecessary actions.';
    }


    if (/uac|cancelled by user|canceled by user|權限|denied/.test(text)) {
        return 'This failure is related to permissions or UAC. Explain the need for administrator approval before the next run.';
    }


    if (/download|下載|timeout|network|連線/.test(text)) {
        return 'This failure is likely related to networking or the download phase. Check connectivity, source endpoints, and firewall rules first.';
    }


    if (/verify|經驗證/.test(text)) {
        return 'The install flow may have completed, but verification did not pass. Review whether the final verify condition actually matches the current machine.';
    }


    return 'Review the failure highlights before the next similar run, explain the risk to the user, and adjust the SOP or prerequisite checks if needed.';
}

function buildExperienceMarkdown(task, sop) {
    const completedAt = task?.completedAt ? new Date(task.completedAt) : new Date();
    const highlights = pickExperienceHighlights(task);
    const advice = redactSensitiveText(buildExperienceAdvice(task, highlights));
    const summary = task.status === 'success'
        ? 'This task completed successfully and can serve as a reference for similar future setup flows.'
        : task.status === 'skipped'
            ? 'This task was skipped because the target already existed or did not need to be repeated.'
            : 'This task did not complete successfully. Record the failure cause and pitfalls to avoid repeating them.';
    const lines = [
        `## ${completedAt.toISOString()} - ${redactSensitiveText(escapeMarkdown(task.title || sop?.name || task.id))}`,
        '',
        `- Task ID: \`${redactSensitiveText(escapeMarkdown(task.id || ''))}\``,
        `- SOP ID: \`${redactSensitiveText(escapeMarkdown(task.skillId || sop?.id || 'dynamic'))}\``,
        `- Status: \`${redactSensitiveText(escapeMarkdown(task.status || 'unknown'))}\``,
        `- Duration: ${getTaskDurationText(task)}`,
        `- Summary: ${redactSensitiveText(summary)}`,
        `- Advice: ${advice}`,
        ''
    ];
    if (highlights.length > 0) {
        lines.push('### Highlights', '');
        highlights.forEach(item => lines.push(`- ${item}`));
        lines.push('');
    }


    return lines.join('\n');
}

function detectAgentFinanceIntent(message = '') {
    const text = String(message || '');
    const hasWorkbook = /\.xlsx\b/i.test(text);
    const hasFinance = /(財報|earnings|financial report|quarterly results|季報|年報)/i.test(text);
    const hasUpdateAction = /(更新|update|填入|填寫|整理|refresh|sync)/i.test(text);
    return hasWorkbook && hasFinance && hasUpdateAction;
}

function detectGameResearchIntent(message = '') {
    const text = String(message || '');
    return /(攻略|教學|打法|build|walkthrough|guide|影片|youtube|video)/i.test(text)
        && /(遊戲|game|steam|boss|關卡|任務|角色|配裝)/i.test(text);
}

function extractWingetSearchQuery(message = '') {
    const text = String(message || '').toLowerCase();
    const keywordMap = [
        { pattern: /(繪圖|畫圖|畫畫|插畫|繪畫|drawing|paint|sketch)/i, query: 'drawing' },
        { pattern: /(修圖|影像|圖片編輯|image|photo|edit)/i, query: 'image editor' },
        { pattern: /(影片|剪輯|video|editor)/i, query: 'video editor' },
        { pattern: /(筆記|note|markdown)/i, query: 'notes' },
        { pattern: /(瀏覽器|browser)/i, query: 'browser' },
        { pattern: /(解壓縮|壓縮|zip|rar|archive)/i, query: 'archive' },
        { pattern: /(遠端|remote desktop|rdp)/i, query: 'remote desktop' },
    ];
    const mapped = keywordMap.find(entry => entry.pattern.test(text));
    if (mapped) return mapped.query;
    const cleaned = text
        .replace(/請|幫我|想找|想要|推薦|建議|值得|有什麼|有哪些|可以|軟體|app|工具|程式|應用|下載|安裝/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return cleaned || 'software';
}

function parseWingetSearchOutput(output = '') {
    const lines = String(output || '').split(/\r?\n/).map(line => line.trimEnd()).filter(Boolean);
    const packages = [];
    let tableStarted = false;
    for (const line of lines) {
        if (/^-{3,}/.test(line.replace(/\s/g, ''))) {
            tableStarted = true;
            continue;
        }


        if (!tableStarted) continue;
        if (/^The following packages/i.test(line) || /^No package found/i.test(line)) continue;
        const match = line.match(/^(.*?)\s{2,}([A-Za-z0-9][A-Za-z0-9._-]+)\s{2,}(\S+)\s{2,}(\S+)(?:\s{2,}(\S+))?$/);
        if (!match) continue;
        const [, name, id, version, matchType, source] = match;
        packages.push({
            name: name.trim(),
            id: id.trim(),
            version: version.trim(),
            matchType: matchType.trim(),
            source: (source || '').trim() || 'winget',
        });
    }


    return packages;
}

function slugifyWingetPackage(input = '') {
    return String(input || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'package';
}

function escapeRegExp(text = '') {
    return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatUsdBillions(value = 0) {
    const amount = Number(value || 0);
    if (!Number.isFinite(amount)) return 'N/A';
    return `$${(amount / 1_000_000_000).toFixed(2)}B`;
}

function escapePowerShellSingleQuoted(value = '') {
    return String(value).replace(/'/g, "''");
}

function buildTaskExportPayload(tasks = [], agentVersion = '', exportedAt = new Date().toISOString()) {
    return { exportedAt, agentVersion, tasks };
}

// 執行狀態只活在記憶體，重啟後仍標為 running 的任務必然已被中斷；
// 留著它會永久隱藏刪除鈕、擋住 CLEAR_ALL，並讓同一支 SOP 無法重新加入。
function reconcileInterruptedTasks(tasks = []) {
    const list = Array.isArray(tasks) ? tasks : [];
    let interrupted = 0;
    const reconciled = list.map((task) => {
        if (task?.status !== 'running') return task;
        interrupted += 1;
        return {
            ...task,
            status: 'failed',
            logs: [...(task.logs || []), {
                level: 'error',
                message: 'Task execution interrupted: the server stopped before it finished.',
                timestamp: new Date().toISOString(),
            }],
        };
    });
    return { tasks: reconciled, interrupted };
}

const IMPORTABLE_TASK_STATUSES = ['pending', 'running', 'success', 'failed', 'skipped'];

// 匯入檔是使用者提供的任意 JSON，整份取代 todoList 後會直接落地。
// 不良元素會讓 publicTodoList() 的解構或 task.logs.map() 拋錯，使工作清單在每次輪詢都 500，
// 且因為已寫入 tasks.json，重啟也救不回來；因此在這裡一次性驗證，失敗就整批拒絕。
function validateImportedTasks(tasks) {
    if (!Array.isArray(tasks)) {
        return { error: 'Invalid format: expected { tasks: [...] }' };
    }
    const seen = new Set();
    for (let index = 0; index < tasks.length; index += 1) {
        const task = tasks[index];
        const label = `tasks[${index}]`;
        if (!task || typeof task !== 'object' || Array.isArray(task)) {
            return { error: `Invalid task at ${label}: expected an object` };
        }
        if (typeof task.id !== 'string' || !task.id.trim()) {
            return { error: `Invalid task at ${label}: missing a task id` };
        }
        if (typeof task.title !== 'string' || !task.title.trim()) {
            return { error: `Invalid task at ${label}: title must be a non-empty string` };
        }
        if (seen.has(task.id)) {
            return { error: `Duplicate task id: ${task.id}` };
        }
        seen.add(task.id);
        for (const field of ['description', 'skillId', 'category', 'dynamicCmd']) {
            if (task[field] !== undefined && task[field] !== null && typeof task[field] !== 'string') {
                return { error: `Invalid task at ${label}: ${field} must be a string or null` };
            }
        }
        if (task.action !== undefined && !['install', 'uninstall'].includes(task.action)) {
            return { error: `Invalid task at ${label}: action must be install or uninstall` };
        }
        if (task.progress !== undefined && (
            typeof task.progress !== 'number'
            || !Number.isFinite(task.progress)
            || task.progress < 0
            || task.progress > 100
        )) {
            return { error: `Invalid task at ${label}: progress must be a number between 0 and 100` };
        }
        for (const field of ['createdAt', 'completedAt']) {
            if (task[field] !== undefined && task[field] !== null && (
                typeof task[field] !== 'string' || Number.isNaN(Date.parse(task[field]))
            )) {
                return { error: `Invalid task at ${label}: ${field} must be an ISO date string or null` };
            }
        }
        if (task.logs !== undefined) {
            if (!Array.isArray(task.logs)) {
                return { error: `Invalid task at ${label}: logs must be an array` };
            }
            for (let logIndex = 0; logIndex < task.logs.length; logIndex += 1) {
                const entry = task.logs[logIndex];
                if (typeof entry !== 'string' && (!entry || typeof entry !== 'object' || Array.isArray(entry))) {
                    return { error: `Invalid task at ${label}: logs[${logIndex}] must be an object or string` };
                }
            }
        }
        if (task.status !== undefined && !IMPORTABLE_TASK_STATUSES.includes(task.status)) {
            return { error: `Invalid task at ${label}: unknown status ${JSON.stringify(task.status)}` };
        }
    }
    return { tasks };
}

// tasks.json 可能被手動編輯、舊版程式或別台機器寫入；loadTasks() 原本原樣信任內容，
// 單一 null 或缺少 id/title 的元素就會讓 /api/todo 與 /api/chat 的任務上下文永久 500。
// 啟動時只保留可用的任務物件（重複 id 留第一筆），其餘丟棄並回報，讓損壞檔案能自我修復。
function sanitizeLoadedTasks(tasks) {
    if (!Array.isArray(tasks)) {
        return { tasks: [], dropped: 0, invalidSource: tasks !== undefined && tasks !== null };
    }
    const seen = new Set();
    const kept = [];
    let dropped = 0;
    for (const task of tasks) {
        if (!task || typeof task !== 'object' || Array.isArray(task)) {
            dropped += 1;
            continue;
        }
        if (typeof task.id !== 'string' || !task.id.trim()) {
            dropped += 1;
            continue;
        }
        if (typeof task.title !== 'string' || !task.title.trim()) {
            dropped += 1;
            continue;
        }
        const key = task.id.trim();
        if (seen.has(key)) {
            dropped += 1;
            continue;
        }
        seen.add(key);
        kept.push(task);
    }
    return { tasks: kept, dropped, invalidSource: false };
}

// 全域 log 只保留最近 500 筆；序號單調遞增，客戶端游標才不會因丟棄最舊項目而錯位。
const LOG_BUFFER_LIMIT = 500;

function appendLogWithSeq(buffer = [], entry = {}, limit = LOG_BUFFER_LIMIT) {
    const last = buffer[buffer.length - 1];
    const seq = (last && Number.isFinite(last.seq) ? last.seq : 0) + 1;
    const stored = { ...entry, seq };
    buffer.push(stored);
    while (buffer.length > limit) buffer.shift();
    return stored;
}

function selectLogsForClient(allLogs = [], sinceParam = '') {
    const since = Number.parseInt(String(sinceParam ?? ''), 10);
    const tail = allLogs[allLogs.length - 1];
    const lastSeq = tail && Number.isFinite(tail.seq) ? tail.seq : 0;
    if (!Number.isSafeInteger(since) || since <= 0) {
        return { logs: allLogs, total: lastSeq };
    }
    // 游標大於最新序號（伺服器重啟）或已落在被丟棄的區段（緩衝滿了）都無法再接續，回全部並要求前端重置。
    const headSeq = allLogs.length && Number.isFinite(allLogs[0].seq) ? allLogs[0].seq : 1;
    if (since > lastSeq || since < headSeq - 1) {
        return { logs: allLogs, total: lastSeq, reset: true };
    }
    return { logs: allLogs.filter((entry) => entry.seq > since), total: lastSeq };
}

function buildNvidiaSnapshotLines(snapshot = {}) {
    const periodLabel = snapshot.periodEnd || 'N/A';
    const filedLabel = snapshot.filedAt || 'N/A';
    return [
        `Period End: ${periodLabel}`,
        `Filed Date: ${filedLabel}`,
        `Revenue: ${formatUsdBillions(snapshot.revenue)}`,
        `Net Income: ${formatUsdBillions(snapshot.netIncome)}`,
        `Diluted EPS: ${snapshot.epsDiluted === null ? 'N/A' : snapshot.epsDiluted}`,
        `Source: ${snapshot.source || 'N/A'}`,
    ];
}

function formatExtractedSourcesSummary(extracted = [], locale = 'zh-TW') {
    return (locale === 'en-US' ? 'Extracted source content:\n' : '已自動抓取來源內容：\n') +
        extracted.map((item, index) => [
            `Source ${index + 1}: ${item.title || '(untitled)'}`,
            `URL: ${item.url}`,
            item.text,
        ].filter(Boolean).join('\n')).join('\n\n');
}

function unquoteYamlScalar(value = '') {
    return String(value || '').trim().replace(/^["']|["']$/g, '');
}

// agentskills.io 的 SKILL.md 把 category / tags 縮排在 metadata: 底下，
// 只比對行首鍵會讓每支 skill 的 tags 變空、category 退回 'Skills'。
function parseSkillFrontmatter(frontmatter = '', fallbackName = '') {
    const entries = [];
    String(frontmatter || '').split(/\r?\n/).forEach((line) => {
        const listItem = line.match(/^\s*-\s+(.*)$/);
        if (listItem) {
            const owner = entries[entries.length - 1];
            if (owner && !owner.value) owner.items.push(unquoteYamlScalar(listItem[1]));
            return;
        }
        const field = line.match(/^(\s*)([A-Za-z_][A-Za-z0-9_-]*):(.*)$/);
        if (!field) return;
        entries.push({ indent: field[1].length, key: field[2], value: field[3].trim(), items: [] });
    });

    const shallowest = (key) => entries.reduce((picked, entry) => (
        entry.key === key && (!picked || entry.indent < picked.indent) ? entry : picked
    ), null);
    const scalar = (key) => {
        const entry = shallowest(key);
        return entry ? unquoteYamlScalar(entry.value) : '';
    };

    const tagsEntry = shallowest('tags');
    const tags = tagsEntry
        ? (tagsEntry.items.length
            ? tagsEntry.items.filter(Boolean)
            // spec 寫 ["system", "tool"]，但內建與 Hermes skill 實際用空白分隔的關鍵字。
            : unquoteYamlScalar(tagsEntry.value).replace(/^\[|\]$/g, '').split(/[,\s]+/).map(unquoteYamlScalar).filter(Boolean))
        : [];

    return {
        name: scalar('name') || fallbackName,
        description: scalar('description'),
        category: scalar('category') || 'Skills',
        tags,
        source: scalar('source'),
    };
}

module.exports = {
    tokenizeForMatch,
    expandSearchAliases,
    scoreByTokenSet,
    escapeMarkdown,
    redactSensitiveText,
    compactMarkdownSnippet,
    buildChatHistoryForRequest,
    normalizeChalkboardAttachment,
    getTaskDurationText,
    pickExperienceHighlights,
    buildExperienceMarkdown,
    detectAgentFinanceIntent,
    detectGameResearchIntent,
    extractWingetSearchQuery,
    parseWingetSearchOutput,
    slugifyWingetPackage,
    escapeRegExp,
    formatUsdBillions,
    buildNvidiaSnapshotLines,
    formatExtractedSourcesSummary,
    escapePowerShellSingleQuoted,
    buildTaskExportPayload,
    reconcileInterruptedTasks,
    sanitizeLoadedTasks,
    validateImportedTasks,
    parseSkillFrontmatter,
    appendLogWithSeq,
    LOG_BUFFER_LIMIT,
    selectLogsForClient,
};
