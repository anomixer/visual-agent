'use strict';

// Trusted-source harness: allowlisted imports and in-memory APPDATA prevent real system changes.
const assert = require('node:assert/strict');
const hostFs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const express = require('express');

const ROOT = path.resolve(__dirname, '../..');
const SERVER = path.join(ROOT, 'src/server.js');
const FIXTURE_SOP_ID = 'consent_fixture_6d1972a9_primary';
const OTHER_SOP_ID = 'consent_fixture_6d1972a9_other';
const SOURCE_URL = 'https://example.com/consent-fixture/source';
const SOURCE_TEXT = 'Synthetic source fact: the consent fixture contains exactly 17 samples.';
const clone = (value) => JSON.parse(JSON.stringify(value));

function createMemoryFs(root, deny, clock = () => Date.now()) {
    const files = new Map();
    const mtimes = new Map();
    const dirs = new Set([root]);
    const key = (file) => path.resolve(String(file));
    let writeFailure = null;
    let readFailure = null;
    let statFailure = null;
    const checkWrite = (file) => {
        const resolved = key(file);
        const relative = path.relative(root, resolved);
        if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
            deny(`fs write outside sandbox: ${resolved}`);
        }
        return resolved;
    };
    const guardWrite = (file) => {
        const resolved = checkWrite(file);
        const failure = writeFailure && writeFailure(resolved);
        if (failure) throw failure;
        return resolved;
    };
    const missing = (file) => Object.assign(new Error(`ENOENT: ${file}`), { code: 'ENOENT' });
    const eisdir = (file) => Object.assign(
        new Error(`EISDIR: illegal operation on a directory, read '${file}'`),
        { code: 'EISDIR' },
    );
    const isDirectory = (resolved) => dirs.has(resolved) && !files.has(resolved);
    const api = {
        existsSync: (file) => files.has(key(file)) || dirs.has(key(file)),
        mkdirSync(file) {
            const resolved = checkWrite(file);
            dirs.add(resolved);
            if (!mtimes.has(resolved)) mtimes.set(resolved, clock());
        },
        readFileSync(file, options) {
            const failed = typeof readFailure === 'function' ? readFailure(file) : null;
            if (failed) throw failed;
            const resolved = key(file);
            if (isDirectory(resolved)) throw eisdir(file);
            const data = files.get(resolved);
            if (!data) throw missing(file);
            const encoding = typeof options === 'string' ? options : options?.encoding;
            return encoding ? data.toString(encoding) : Buffer.from(data);
        },
        writeFileSync(file, data, options) {
            const encoding = typeof options === 'string' ? options : options?.encoding;
            const resolved = guardWrite(file);
            files.set(resolved, Buffer.from(data, encoding || 'utf8'));
            mtimes.set(resolved, clock());
        },
        appendFileSync(file, data, options) {
            const resolved = guardWrite(file);
            const previous = files.get(resolved) || Buffer.alloc(0);
            const encoding = typeof options === 'string' ? options : options?.encoding;
            files.set(resolved, Buffer.concat([previous, Buffer.from(data, encoding || 'utf8')]));
            mtimes.set(resolved, clock());
        },
        renameSync(from, to) {
            const source = checkWrite(from);
            const destination = guardWrite(to);
            if (!files.has(source)) throw missing(from);
            files.set(destination, files.get(source));
            files.delete(source);
            if (mtimes.has(source)) {
                mtimes.set(destination, mtimes.get(source));
                mtimes.delete(source);
            }
        },
        unlinkSync(file) {
            const resolved = checkWrite(file);
            if (!files.has(resolved)) throw missing(file);
            files.delete(resolved);
            mtimes.delete(resolved);
        },
        statSync(file) {
            const failed = typeof statFailure === 'function' ? statFailure(file) : null;
            if (failed) throw failed;
            const resolved = key(file);
            const hasFile = files.has(resolved);
            const hasDir = dirs.has(resolved);
            if (!hasFile && !hasDir) throw missing(file);
            const size = hasFile ? files.get(resolved).length : 0;
            const mtime = new Date(mtimes.get(resolved) ?? clock());
            return {
                size,
                mtime,
                mtimeMs: mtime.getTime(),
                isDirectory: () => hasDir && !hasFile,
                isFile: () => hasFile,
            };
        },
        readdirSync(dir, options) {
            const resolved = key(dir);
            if (!dirs.has(resolved)) throw missing(dir);
            const children = [...new Set([...dirs, ...files.keys()])]
                .filter((entry) => entry !== resolved && path.dirname(entry) === resolved);
            return children.map((entry) => options?.withFileTypes ? {
                name: path.basename(entry),
                isDirectory: () => dirs.has(entry),
                isFile: () => files.has(entry),
            } : path.basename(entry));
        },
    };
    return {
        api: new Proxy(api, {
            get(target, name) {
                if (Object.hasOwn(target, name)) return target[name];
                return deny(`unimplemented fs.${String(name)}`);
            },
        }),
        snapshot: () => Object.fromEntries([...files].map(([file, data]) => [file, data.toString('utf8')])),
        setWriteFailure(predicate) { writeFailure = predicate; },
        setReadFailure(predicate) { readFailure = predicate; },
        setStatFailure(predicate) { statFailure = predicate; },
        throwIfWriteFails(file) {
            const failure = writeFailure && writeFailure(key(file));
            if (failure) throw failure;
        },
    };
}

function createChatHarness({ seedFiles = {}, seedDirs = [], playwright, executor, sops, codingDelegate = null, initialWriteFailure = null, initialReadFailure = null } = {}) {
    assert.ok(initialWriteFailure === null || typeof initialWriteFailure === 'function');
    assert.ok(initialReadFailure === null || typeof initialReadFailure === 'function');
    assert.ok(codingDelegate === null || (typeof codingDelegate === 'object'
        && typeof codingDelegate.handleCodingChatCommand === 'function'
        && typeof codingDelegate.runCodingDelegation === 'function'));
    assert.ok(Array.isArray(seedDirs));
    const sandboxRoot = path.join(ROOT, 'test', `.chat-harness-${crypto.randomUUID()}`);
    const violations = [];
    const consoleEntries = [];
    const llmCalls = [];
    const healthCalls = [];
    const browserCalls = [];
    const executorCalls = [];
    const timers = new Set();
    let replies = [];
    let onChat = null;
    let onHealth = null;
    const modelSwitches = [];
    let settingsFailure = null;
    let now = Date.parse('2026-10-28T12:00:00Z');
    const deny = (operation) => {
        violations.push(operation);
        throw new Error(`Chat harness blocked: ${operation}`);
    };
    const blocked = (label) => new Proxy(Object.create(null), {
        get: (_target, property) => deny(`${label}.${String(property)}`),
    });
    const memory = createMemoryFs(sandboxRoot, deny, () => now);
    // 相對於 sandboxRoot 的路徑；在 server 模組載入前寫入，才能測到 loadTasks() 這類啟動行為。
    for (const [relative, content] of Object.entries(seedFiles)) {
        const target = path.join(sandboxRoot, relative);
        // 父目錄也要存在，目錄掃描（例如 Playwright 執行檔搜尋）才看得到種子檔案。
        for (let dir = path.dirname(target); dir.startsWith(sandboxRoot) && dir !== sandboxRoot; dir = path.dirname(dir)) {
            memory.api.mkdirSync(dir);
        }
        memory.api.writeFileSync(target, content, 'utf8');
    }
    // 種入空目錄（例如以目錄冒充 exp-YYYYMMDD.md，讓 readFileSync 拋 EISDIR）。
    for (const relative of seedDirs) {
        memory.api.mkdirSync(path.join(sandboxRoot, relative));
    }
    memory.setWriteFailure(initialWriteFailure);
    memory.setReadFailure(initialReadFailure);
    const fixtures = sops ? clone(sops) : [FIXTURE_SOP_ID, OTHER_SOP_ID].map((id, index) => ({
        id,
        name: `Consent fixture ${index + 1}`,
        description: 'Synthetic consent test only; no executable commands.',
        category: 'Test',
        steps: { check: { commands: [] }, install: { commands: [] } },
    }));
    const fakeProcess = {
        env: {
            APPDATA: path.join(sandboxRoot, 'appdata'),
            LOCALAPPDATA: path.join(sandboxRoot, 'localappdata'),
            COMPUTERNAME: 'CONSENT-FIXTURE-PC', USERNAME: 'consent-fixture-user',
        },
        pid: 424242, platform: 'win32', version: 'v20.0.0-test',
        execPath: path.join(sandboxRoot, 'node.exe'),
        cwd: () => sandboxRoot,
        kill(pid, signal) {
            if (signal !== 0) return deny(`process.kill signal ${signal}`);
            if (pid === 424242) return true;
            const error = new Error(`No such process: ${pid}`);
            error.code = 'ESRCH';
            throw error;
        },
        on: () => fakeProcess,
        exit: () => deny('process.exit'),
    };
    const fakeOs = {
        homedir: () => path.join(sandboxRoot, 'home'),
        tmpdir: () => path.join(sandboxRoot, 'tmp'),
        hostname: () => 'CONSENT-FIXTURE-PC',
        userInfo: () => ({ username: 'consent-fixture-user' }),
        totalmem: () => 16 * 1024 ** 3, freemem: () => 8 * 1024 ** 3,
        release: () => 'fixture',
    };
    class ClockDate extends Date {
        constructor(...args) { super(...(args.length ? args : [now])); }
        static now() { return now; }
    }
    class InertExecutor extends EventEmitter {
        async runPhaseCommands(_commands, phase) {
            executorCalls.push({ method: 'runPhaseCommands', phase });
            if (phase !== 'check') deny(`SOPExecutor phase ${phase}`);
            return { success: true, outputs: [{ stdout: 'False' }] };
        }
        isCheckSatisfied() { return false; }
        async execute() { return deny('SOPExecutor.execute'); }
    }
    let remoteService = null;
    class FakeRemoteService {
        constructor(options = {}) {
            this.options = options;
            this.sessions = new Map();
            this.messages = [];
            remoteService = this;
        }
        getState() {
            return { sessions: clone([...this.sessions.values()]), localIps: ['127.0.0.1'], started: false };
        }
        getSession(sessionId) { return this.sessions.get(sessionId) || null; }
        requireSession(sessionId) {
            const session = this.getSession(sessionId);
            if (!session) throw new Error('Session not found');
            if (session.status !== 'active') throw new Error('Session is not active');
            return session;
        }
        record(method, sessionId, payload) {
            this.messages.push({ method, sessionId, payload: clone(payload) });
            this.options.onStateChanged?.();
        }
        sendAiStatus(sessionId, payload) {
            this.requireSession(sessionId);
            this.record('sendAiStatus', sessionId, payload);
            return payload;
        }
        sendChatMessage(sessionId, payload) {
            this.requireSession(sessionId);
            this.record('sendChatMessage', sessionId, payload);
            return payload;
        }
        sendSystemMessage(sessionId, text, options) {
            this.requireSession(sessionId);
            this.record('sendSystemMessage', sessionId, { text, options });
            return { text };
        }
        disconnectSession(sessionId, reason = 'Disconnected by local user.') {
            const session = this.getSession(sessionId);
            if (!session) return;
            session.status = 'disconnected';
            session.disconnectReason = reason;
            this.options.onStateChanged?.();
        }
        forgetSession(sessionId) {
            if (!this.sessions.delete(sessionId)) return { success: true };
            this.options.onStateChanged?.();
            return { success: true };
        }
        start() { return deny('RemoteAgentService.start'); }
    }
    const fakeLlm = {
        getCurrentProvider: () => 'Fixture',
        getCurrentModel: () => 'consent-fixture-text',
        getCurrentVisionModel: () => '',
        getCurrentBaseUrl: () => 'https://example.com/fixture-llm',
        getCurrentApiKey: () => '',
        getCurrentAuthType: () => 'api-key',
        getCurrentAuthConfig: () => ({}),
        modelSupportsVision: () => false,
        getVisionCapableModel: async () => '',
        listModels: async () => ['consent-fixture-text'],
        checkOllamaStatus: async () => ({ available: true, modelReady: true, modelName: 'consent-fixture-text' }),
        // 真實 llm.js 的寫檔失敗行為由 test/llm-config-save.test.js 覆蓋；這裡只重現「呼叫端會收到錯誤」。
        setCurrentModel(modelName) {
            modelSwitches.push(modelName);
            if (settingsFailure) throw settingsFailure;
        },
        updateProviderSettings() {
            if (settingsFailure) throw settingsFailure;
        },
        async chatWithLLM(message, history, options, locale) {
            llmCalls.push({ message, history: clone(history), locale, aborted: !!options?.signal?.aborted });
            if (onChat) await onChat({ message, locale, signal: options?.signal });
            if (!replies.length) return deny('unscripted llm.chatWithLLM');
            const reply = replies.shift();
            options?.onDelta?.(reply);
            return reply;
        },
    };
    const browserSpy = async (params) => {
        browserCalls.push(clone(params));
        const mode = String(params.mode || '').toLowerCase();
        const url = params.url || SOURCE_URL;
        const parsed = new URL(url);
        if (parsed.origin !== 'https://example.com' || parsed.username || parsed.password) {
            return deny(`browser URL outside example.com: ${url}`);
        }
        if (!['search', 'extract_text', 'fetch_title', 'snapshot', 'open', 'navigate'].includes(mode)) {
            return deny(`browser mode ${mode}`);
        }
        return {
            success: true, mode, url, title: 'Consent fixture source', text: SOURCE_TEXT,
            source: 'fixture',
            results: [{ title: 'Consent fixture source', url: SOURCE_URL }],
        };
    };

    const context = vm.createContext({
        Buffer, URL, URLSearchParams, AbortController, AbortSignal,
        Date: ClockDate, process: fakeProcess,
        console: Object.fromEntries(['log', 'warn', 'error', 'info', 'debug'].map((level) => [
            level, (...args) => consoleEntries.push({ level, message: args.map(String).join(' ') }),
        ])),
        fetch: () => deny('global fetch'),
        setTimeout(callback, delay, ...args) {
            const timer = setTimeout(() => { timers.delete(timer); callback(...args); }, delay);
            timers.add(timer);
            return timer;
        },
        clearTimeout(timer) { timers.delete(timer); clearTimeout(timer); },
        setInterval: () => deny('setInterval'),
    });
    const realFiles = new Set([
        SERVER,
        ...['pure.js', 'local-api-security.js', 'native-dialogs.js', 'task-run-log.js', 'remote-ai-queue.js', 'remote-profile.js', 'atomic-temp.js', 'agent/actions.js', 'agent/consent.js',
            'agent/loop-budget.js', 'agent/prompts.js', 'agent/sop-templates.js', 'llm/protocol.js',
            'coding-cli.js', 'coding-delegate.js'].map((file) => path.join(ROOT, 'src', file)),
    ]);
    const injected = new Map([
        ['express', express], ['path', path], ['fs', memory.api], ['crypto', crypto],
        ['os', fakeOs],
        ['child_process', { execSync: () => deny('child_process.execSync'),
            spawnSync: () => deny('child_process.spawnSync'), spawn: () => deny('child_process.spawn') }],
        ['net', blocked('net')],
        // 預設拒絕啟動瀏覽器；只有明確傳入假 playwright 的測試才能走 Browser session 路徑。
        ['playwright', playwright || { chromium: { launch: () => deny('playwright.chromium.launch') } }],
        [path.join(ROOT, 'src/sop-parser.js'), { loadAllSOPs: () => clone(fixtures) }],
        [path.join(ROOT, 'src/sop-executor.js'), { SOPExecutor: executor || InertExecutor }],
        [path.join(ROOT, 'src/llm.js'), fakeLlm],
        [path.join(ROOT, 'src/system.js'), { getSystemHealth: async (options = {}) => {
            healthCalls.push({ hasSignal: !!options.signal, aborted: !!options.signal?.aborted });
            if (onHealth) await onHealth(options);
            return {
                cpu: { model: 'Fixture CPU', load: 0 }, gpu: { name: 'Fixture GPU', load: 0 },
                ram: { total: 16 * 1024 ** 3, usage: 50 }, disk: { drives: [], volumes: [] },
            };
        } }],
        [path.join(ROOT, 'src/remote-agent.js'), {
            DEFAULT_REMOTE_PORT: 19168, RemoteAgentService: FakeRemoteService,
            getLocalIPv4List: () => ['127.0.0.1'],
        }],
        [path.join(ROOT, 'src/safe-fetch.js'), { safeFetchText: () => deny('safeFetchText') }],
        // debug.log 的輪替與尾端讀取由 test/debug-log.test.js 以暫存目錄覆蓋，這裡不碰檔案系統。
        // 但仍要重現「磁碟滿時 append 會拋錯」，否則測不到 fileLog 的 best-effort 保護。
        [path.join(ROOT, 'src/debug-log.js'), {
            appendDebugLog: (logPath) => memory.throwIfWriteFails(logPath),
            readDebugLogTail: (logPath) => ({ path: logPath, lines: [], exists: false }),
        }],
        [path.join(ROOT, 'package.json'), JSON.parse(hostFs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))],
    ]);
    // 委派模組會啟動外部子程序；HTTP 測試必須注入假模組，不能真的 spawn。
    if (codingDelegate) injected.set(path.join(ROOT, 'src/coding-delegate.js'), codingDelegate);
    const cache = new Map();
    const sourceHashes = {};
    function load(file) {
        if (cache.has(file)) return cache.get(file).exports;
        if (!realFiles.has(file)) return deny(`module ${file}`);
        let source = hostFs.readFileSync(file, 'utf8');
        sourceHashes[path.relative(ROOT, file)] = crypto.createHash('sha256').update(source).digest('hex');
        if (file === SERVER) {
            // Fail rather than accidentally remove a route or run a changed startup.
            const startup = source.match(/\r?\nstartVisualAgentServer\(\)\.catch\(\(error\) => \{\r?\n(?:[ \t]+[^\r\n]*\r?\n)*\}\);\s*$/);
            assert.ok(startup, 'Expected ONLY the final startVisualAgentServer().catch invocation');
            source = source.slice(0, startup.index) + `
module.exports = {
    app,
    buildOnDemandSkillAndSopContext,
    buildLocalAgentContext,
    buildLocalHardwareStatusReply,
    buildLatestChalkboardContext,
    buildPeerAiContinuationText,
    getRemoteProfile,
    loadExperienceContext,
    setBrowserOperation(operation) { runBrowserUseOperation = operation; },
    setSopAction(id, action) {
        sopStateCache.set(id, { state: { installed: action === 'uninstall', supportsUninstall: true, recommendedAction: action } });
    },
    setTasks(tasks, runningId) {
        todoList = JSON.parse(JSON.stringify(tasks));
        runningSOP = runningId;
        saveTasks();
    },
    getState() {
        return JSON.parse(JSON.stringify({
            todoList, runningSOP, logs,
            histories: Object.fromEntries(localChatHistoryBySession),
        }));
    },
};
`;
        }
        const module = { exports: {} };
        cache.set(file, module);
        const injectedRequire = (specifier) => {
            let resolved = specifier.replace(/^node:/, '');
            if (specifier.startsWith('.')) {
                resolved = path.resolve(path.dirname(file), specifier);
                if (!path.extname(resolved)) resolved += '.js';
            }
            if (injected.has(resolved)) return injected.get(resolved);
            if (realFiles.has(resolved)) return load(resolved);
            return deny(`require(${specifier}) from ${file}`);
        };
        const wrapper = new vm.Script(`(function(exports, require, module, __filename, __dirname) {\n${source}\n})`, { filename: file });
        wrapper.runInContext(context)(module.exports, injectedRequire, module, file, path.dirname(file));
        return module.exports;
    }
    const captured = load(SERVER);
    captured.setBrowserOperation(browserSpy);
    const listen = captured.app.listen.bind(captured.app);
    captured.app.listen = (port, host, ...args) => {
        if (host !== '127.0.0.1' || !Number.isInteger(port) || port < 0 || port > 65535) {
            return deny('app.listen must use a numeric port and 127.0.0.1');
        }
        return listen(port, host, ...args);
    };
    return {
        app: captured.app, buildOnDemandSkillAndSopContext: captured.buildOnDemandSkillAndSopContext,
        buildLocalAgentContext: captured.buildLocalAgentContext,
        buildLocalHardwareStatusReply: captured.buildLocalHardwareStatusReply,
        buildLatestChalkboardContext: captured.buildLatestChalkboardContext,
        buildPeerAiContinuationText: captured.buildPeerAiContinuationText,
        getRemoteProfile: captured.getRemoteProfile,
        loadExperienceContext: captured.loadExperienceContext,
        sandboxRoot, sourceHashes,
        fixtures: clone(fixtures), llmCalls, healthCalls, browserCalls, executorCalls, consoleEntries, modelSwitches,
        setReplies(next) {
            assert.ok(Array.isArray(next) && next.every((reply) => typeof reply === 'string'));
            replies = next.slice();
        },
        setChatHook(hook) {
            assert.ok(hook === null || typeof hook === 'function');
            onChat = hook;
        },
        setHealthHook(hook) {
            assert.ok(hook === null || typeof hook === 'function');
            onHealth = hook;
        },
        setTasks(tasks, runningId = tasks.find((task) => task.status === 'running')?.id || null) {
            captured.setTasks(tasks, runningId);
        },
        getState: captured.getState,
        setSopAction: captured.setSopAction,
        setRemoteSession(session) {
            remoteService.sessions.set(session.id, clone(session));
        },
        emitRemoteMessage(sessionId, message, payload = {}) {
            const session = remoteService.getSession(sessionId);
            return remoteService.options.onMessage(clone(session), clone(message), clone(payload));
        },
        disconnectRemoteSession(sessionId, reason) {
            return remoteService.disconnectSession(sessionId, reason);
        },
        getRemoteMessages: () => clone(remoteService.messages),
        getFiles: memory.snapshot,
        failWrites(predicate) {
            assert.ok(predicate === null || typeof predicate === 'function');
            memory.setWriteFailure(predicate);
        },
        failReads(predicate) {
            assert.ok(predicate === null || typeof predicate === 'function');
            memory.setReadFailure(predicate);
        },
        failStats(predicate) {
            assert.ok(predicate === null || typeof predicate === 'function');
            memory.setStatFailure(predicate);
        },
        failSettings(error) {
            assert.ok(error === null || error instanceof Error);
            settingsFailure = error;
        },
        advanceTime(milliseconds) {
            assert.ok(Number.isFinite(milliseconds) && milliseconds >= 0);
            now += milliseconds;
        },
        assertSafe() { assert.deepEqual(violations, [], 'Blocked operations (even if production caught the error)'); },
        dispose() { for (const timer of timers) clearTimeout(timer); timers.clear(); },
    };
}

module.exports = { createChatHarness, FIXTURE_SOP_ID, OTHER_SOP_ID, SOURCE_URL, SOURCE_TEXT };
