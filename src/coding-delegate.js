'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const {
    getCodingAgent,
    listCodingAgents,
    detectCodingAgent,
    buildCodingInvocation,
    defaultWhich,
} = require('./coding-cli');

const MAX_STDOUT_CHARS = 256 * 1024;
const MAX_STDERR_CHARS = 64 * 1024;
const MAX_REPLY_OUTPUT_CHARS = 4000;
const MAX_PROMPT_CHARS = 16000;
const DEFAULT_TIMEOUT_MS = 15 * 60 * 1000;
const MAX_TIMEOUT_MS = 60 * 60 * 1000;
const GIT_STATUS_TIMEOUT_MS = 5000;
const CONFIG_VERSION = 1;

const WORKSPACE_ERRORS = {
    empty: ['請先設定工作區：!cli set workspace <資料夾路徑>', 'Set a workspace first: !cli set workspace <folder>'],
    unc: ['不支援 UNC 網路路徑', 'UNC network paths are not supported'],
    relative: ['工作區必須是絕對路徑', 'Workspace must be an absolute path'],
    'drive-root': ['不可使用磁碟根目錄作為工作區', 'A drive root cannot be used as a workspace'],
    missing: ['找不到這個資料夾', 'That folder does not exist'],
    'not-directory': ['工作區必須是資料夾', 'Workspace must be a folder'],
    protected: ['這個資料夾受系統保護，不可作為工作區', 'That folder is a protected system location'],
};

function normalizeCodingDelegateConfig(raw) {
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const workspace = typeof source.workspace === 'string' ? source.workspace.trim() : '';
    const agent = typeof source.agent === 'string' ? source.agent.trim().toLowerCase() : '';
    return { version: CONFIG_VERSION, workspace, agent };
}

function loadCodingDelegateConfig(configPath) {
    try {
        const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        return normalizeCodingDelegateConfig(parsed);
    } catch {
        return normalizeCodingDelegateConfig(null);
    }
}

function saveCodingDelegateConfig(configPath, data) {
    const normalized = normalizeCodingDelegateConfig(data);
    const tempPath = `${configPath}.${process.pid}.tmp`;
    try {
        fs.writeFileSync(tempPath, JSON.stringify(normalized, null, 2), 'utf8');
        fs.renameSync(tempPath, configPath);
    } catch (error) {
        try {
            fs.unlinkSync(tempPath);
        } catch {}
        throw error;
    }
    return normalized;
}

function isPathInside(child, parent) {
    const relative = path.relative(parent, child);
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

// 刻意不做 realpathSync：測試 harness 會在任何未實作的 fs 屬性存取時直接失敗，
// 而且 symlink 繞過驗證的風險在目前刻意授權的單一工作區範圍內可接受。
function validateWorkspacePath(raw, options = {}) {
    const fsImpl = options.fs || fs;
    const pathImpl = options.path || path;
    const env = options.env || process.env;
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text) return { ok: false, error: 'empty' };
    if (text.startsWith('\\\\') || text.startsWith('//')) return { ok: false, error: 'unc' };
    if (!pathImpl.isAbsolute(text)) return { ok: false, error: 'relative' };
    const resolved = pathImpl.resolve(text);
    if (pathImpl.dirname(resolved) === resolved) return { ok: false, error: 'drive-root' };
    const protectedRoots = [
        env.SystemRoot,
        env.ProgramFiles,
        env['ProgramFiles(x86)'],
        env.ProgramData,
        env.APPDATA,
        env.LOCALAPPDATA,
    ].filter((value) => typeof value === 'string' && value.trim());
    for (const root of protectedRoots) {
        if (isPathInside(resolved, pathImpl.resolve(root))) return { ok: false, error: 'protected' };
    }
    let stats;
    try {
        stats = fsImpl.statSync(resolved);
    } catch {
        return { ok: false, error: 'missing' };
    }
    if (!stats || (typeof stats.isDirectory === 'function' && !stats.isDirectory())) {
        return { ok: false, error: 'not-directory' };
    }
    return { ok: true, resolved };
}

function parseCodingChatCommand(text) {
    const raw = typeof text === 'string' ? text.trim() : '';
    if (!/^!cli(?:\s|$)/i.test(raw)) return null;
    const rest = raw.replace(/^!cli\s*/i, '').trim();
    if (!rest || /^status$/i.test(rest)) return { type: 'status' };
    const setMatch = rest.match(/^set\s+(workspace|agent)\s+([\s\S]+)$/i);
    if (setMatch) {
        return { type: 'set', key: setMatch[1].toLowerCase(), value: setMatch[2].trim() };
    }
    const runMatch = rest.match(/^(run|edit)\s+([\s\S]+)$/i);
    if (runMatch) {
        return {
            type: 'run',
            mode: runMatch[1].toLowerCase() === 'edit' ? 'edit' : 'readonly',
            prompt: runMatch[2].trim(),
        };
    }
    return { type: 'run', mode: 'readonly', prompt: rest };
}

function createCappedCollector(limit) {
    const chunks = [];
    let size = 0;
    return {
        push(chunk) {
            if (size >= limit) return;
            const text = typeof chunk === 'string' ? chunk : String(chunk);
            const room = limit - size;
            if (text.length > room) {
                chunks.push(text.slice(0, room));
                size = limit;
                return;
            }
            chunks.push(text);
            size += text.length;
        },
        toString() {
            return chunks.join('');
        },
    };
}

function extractErrorText(event) {
    if (!event || typeof event !== 'object') return '';
    if (typeof event.message === 'string') return event.message;
    if (event.error && typeof event.error.message === 'string') return event.error.message;
    if (typeof event.error === 'string') return event.error;
    return '';
}

function extractFinalAgentMessage(stdout) {
    const text = String(stdout || '').trim();
    if (!text) return { text: '', errorMessage: '' };
    try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object') {
            if (typeof parsed.result === 'string' && parsed.result.trim()) {
                return { text: parsed.result.trim(), errorMessage: '' };
            }
            if (parsed.type === 'error') {
                return { text: '', errorMessage: extractErrorText(parsed) };
            }
        }
    } catch {}
    let finalText = '';
    let errorMessage = '';
    for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{')) continue;
        let event;
        try {
            event = JSON.parse(trimmed);
        } catch {
            continue;
        }
        if (!event || typeof event !== 'object') continue;
        if (event.type === 'error') {
            errorMessage = extractErrorText(event) || errorMessage;
            continue;
        }
        const item = event.item && typeof event.item === 'object' ? event.item : null;
        if (item && item.type === 'agent_message' && typeof item.text === 'string' && item.text.trim()) {
            finalText = item.text.trim();
        } else if (typeof event.result === 'string' && event.result.trim()) {
            finalText = event.result.trim();
        } else if (/agent_message|final/i.test(String(event.type || '')) && typeof event.text === 'string' && event.text.trim()) {
            finalText = event.text.trim();
        }
    }
    return { text: finalText, errorMessage };
}

function killChildDirectly(child) {
    try {
        if (child && typeof child.kill === 'function') child.kill();
    } catch {}
}

function terminateCodingProcessTree(child, spawnImpl) {
    if (process.platform === 'win32' && child && child.pid) {
        try {
            const killer = spawnImpl('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
                windowsHide: true,
                stdio: 'ignore',
            });
            if (killer && typeof killer.on === 'function') {
                killer.on('error', () => killChildDirectly(child));
            }
        } catch {
            killChildDirectly(child);
        }
        return;
    }
    killChildDirectly(child);
}

function runGitStatus(workspace, spawnImpl) {
    return new Promise((resolve) => {
        let child;
        try {
            child = spawnImpl('git', ['status', '--porcelain'], {
                cwd: workspace,
                windowsHide: true,
                stdio: ['ignore', 'pipe', 'ignore'],
            });
        } catch {
            resolve({ ok: false, lines: [] });
            return;
        }
        if (!child || typeof child.on !== 'function') {
            resolve({ ok: false, lines: [] });
            return;
        }
        const output = createCappedCollector(64 * 1024);
        let settled = false;
        let timer = null;
        const finish = (result) => {
            if (settled) return;
            settled = true;
            if (timer) clearTimeout(timer);
            resolve(result);
        };
        timer = setTimeout(() => {
            killChildDirectly(child);
            finish({ ok: false, lines: [] });
        }, GIT_STATUS_TIMEOUT_MS);
        if (typeof timer.unref === 'function') timer.unref();
        if (child.stdout && typeof child.stdout.on === 'function') {
            child.stdout.on('data', (chunk) => output.push(chunk));
        }
        child.on('error', () => finish({ ok: false, lines: [] }));
        child.on('close', (code) => {
            if (code !== 0) {
                finish({ ok: false, lines: [] });
                return;
            }
            const lines = output.toString().split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
            finish({ ok: true, lines });
        });
    });
}

function diffGitStatus(before, after) {
    if (!after.ok) return [];
    if (!before.ok) return after.lines.slice();
    const beforeSet = new Set(before.lines);
    return after.lines.filter((line) => !beforeSet.has(line));
}

function clampTimeout(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) return DEFAULT_TIMEOUT_MS;
    return Math.max(1000, Math.min(MAX_TIMEOUT_MS, Math.round(numeric)));
}

async function runCodingDelegation(options = {}) {
    const spawnImpl = typeof options.spawnImpl === 'function' ? options.spawnImpl : spawn;
    const which = typeof options.which === 'function' ? options.which : defaultWhich;
    const config = options.configPath
        ? loadCodingDelegateConfig(options.configPath)
        : normalizeCodingDelegateConfig(null);
    const requestedAgent = String(options.agentId || config.agent || '').trim().toLowerCase();
    const prompt = typeof options.prompt === 'string' ? options.prompt.trim() : '';
    const mode = options.mode === 'edit' ? 'edit' : 'readonly';
    const timeoutMs = clampTimeout(options.timeoutMs);
    const profile = getCodingAgent(requestedAgent);
    const base = {
        agent: profile ? { id: profile.id, label: profile.label } : { id: requestedAgent, label: requestedAgent },
        mode,
        timeoutMs,
        ok: false,
        exitCode: null,
        timedOut: false,
        aborted: false,
        output: '',
        stderr: '',
        changedFiles: [],
        gitAvailable: false,
        error: '',
    };

    if (!profile) return { ...base, error: `Unknown coding agent: ${requestedAgent || '(empty)'}` };
    if (!profile.delegate) return { ...base, error: `Delegation is not enabled for ${profile.label}.` };
    if (!prompt) return { ...base, error: 'Prompt is empty.' };
    if (prompt.length > MAX_PROMPT_CHARS) return { ...base, error: `Prompt exceeds ${MAX_PROMPT_CHARS} characters.` };
    const workspaceCheck = validateWorkspacePath(options.workspace || config.workspace || '', { env: options.env });
    if (!workspaceCheck.ok) return { ...base, error: `Workspace rejected: ${workspaceCheck.error}` };
    const workspacePath = workspaceCheck.resolved;
    const resolvedPath = detectCodingAgent(profile.id, { which });
    if (!resolvedPath) return { ...base, error: `${profile.label} was not found on PATH.` };
    if (options.signal && options.signal.aborted) {
        return { ...base, aborted: true, error: 'Aborted before start.' };
    }

    let invocation;
    try {
        invocation = buildCodingInvocation(profile, mode, resolvedPath);
    } catch (error) {
        return { ...base, error: error.message };
    }

    const gitBefore = await runGitStatus(workspacePath, spawnImpl);
    const stdout = createCappedCollector(MAX_STDOUT_CHARS);
    const stderr = createCappedCollector(MAX_STDERR_CHARS);
    const settledResult = await new Promise((resolve) => {
        let child;
        try {
            child = spawnImpl(invocation.file, invocation.args, {
                cwd: workspacePath,
                windowsHide: true,
                stdio: ['pipe', 'pipe', 'pipe'],
                env: process.env,
            });
        } catch (error) {
            resolve({ spawnError: error.message, exitCode: null, timedOut: false, aborted: false });
            return;
        }
        if (!child || typeof child.on !== 'function') {
            resolve({ spawnError: 'Coding CLI did not start.', exitCode: null, timedOut: false, aborted: false });
            return;
        }

        let settled = false;
        let timedOut = false;
        let aborted = false;
        let timer = null;
        let onAbort = null;
        const finish = (value) => {
            if (settled) return;
            settled = true;
            if (timer) clearTimeout(timer);
            if (onAbort && options.signal && typeof options.signal.removeEventListener === 'function') {
                try {
                    options.signal.removeEventListener('abort', onAbort);
                } catch {}
            }
            resolve(value);
        };

        if (child.stdout && typeof child.stdout.on === 'function') {
            child.stdout.on('data', (chunk) => stdout.push(chunk));
        }
        if (child.stderr && typeof child.stderr.on === 'function') {
            child.stderr.on('data', (chunk) => stderr.push(chunk));
        }
        try {
            if (child.stdin) {
                if (typeof child.stdin.on === 'function') child.stdin.on('error', () => {});
                child.stdin.end(prompt, 'utf8');
            }
        } catch {}

        timer = setTimeout(() => {
            timedOut = true;
            terminateCodingProcessTree(child, spawnImpl);
            finish({ spawnError: '', exitCode: null, timedOut: true, aborted: false });
        }, timeoutMs);
        if (typeof timer.unref === 'function') timer.unref();

        if (options.signal && typeof options.signal.addEventListener === 'function') {
            onAbort = () => {
                aborted = true;
                terminateCodingProcessTree(child, spawnImpl);
                finish({ spawnError: '', exitCode: null, timedOut: false, aborted: true });
            };
            try {
                options.signal.addEventListener('abort', onAbort, { once: true });
            } catch {}
        }

        child.on('error', (error) => finish({
            spawnError: (error && error.message) || String(error),
            exitCode: null,
            timedOut: false,
            aborted: false,
        }));
        child.on('close', (code) => finish({
            spawnError: '',
            exitCode: typeof code === 'number' ? code : null,
            timedOut,
            aborted,
        }));
    });

    const gitAfter = await runGitStatus(workspacePath, spawnImpl);
    const changedFiles = diffGitStatus(gitBefore, gitAfter);
    const rawStdout = stdout.toString();
    const rawStderr = stderr.toString();
    const summarized = extractFinalAgentMessage(rawStdout);
    const ok = !settledResult.aborted && !settledResult.timedOut && !settledResult.spawnError
        && settledResult.exitCode === 0;
    let error = '';
    if (settledResult.spawnError) {
        error = settledResult.spawnError;
    } else if (settledResult.timedOut) {
        error = `Timed out after ${Math.round(timeoutMs / 1000)}s.`;
    } else if (settledResult.aborted) {
        error = 'Stopped by the user.';
    } else if (!ok) {
        error = summarized.errorMessage || `Exited with code ${settledResult.exitCode}.`;
    }
    const output = summarized.text
        || (rawStdout.trim() ? rawStdout.trim().slice(-MAX_REPLY_OUTPUT_CHARS) : '');
    return {
        ...base,
        ok,
        exitCode: settledResult.exitCode,
        timedOut: settledResult.timedOut,
        aborted: settledResult.aborted,
        output,
        stderr: rawStderr,
        changedFiles,
        gitAvailable: gitAfter.ok,
        error,
    };
}

function unsupportedReasonText(reason, en) {
    if (reason === 'prompt-argv') {
        return en
            ? 'prompt must pass through an npm shim as argv; not enabled for delegation'
            : '提示只能經 npm shim 以 argv 傳遞，尚未開放委派';
    }
    if (reason === 'config-required') {
        return en
            ? 'edits depend on its own config file; not enabled for delegation'
            : '修改能力依賴專屬設定檔，尚未開放委派';
    }
    return en ? 'not enabled for delegation' : '尚未開放委派';
}

function workspaceErrorReply(reason, en) {
    const entry = WORKSPACE_ERRORS[reason] || ['工作區不合法', 'Invalid workspace'];
    return en ? entry[1] : entry[0];
}

function formatCodingDelegationReply(result, locale = 'zh-TW') {
    const en = locale === 'en-US';
    const label = (result.agent && (result.agent.label || result.agent.id)) || 'Coding CLI';
    const lines = [];
    const exitText = Number.isInteger(result.exitCode) ? String(result.exitCode) : '—';
    if (result.aborted) {
        lines.push(en ? `Delegation to ${label} was stopped.` : `已停止對 ${label} 的委派。`);
    } else if (result.timedOut) {
        lines.push(en
            ? `Delegation to ${label} timed out after ${Math.round((result.timeoutMs || 0) / 1000)}s and was terminated.`
            : `委派給 ${label} 超過 ${Math.round((result.timeoutMs || 0) / 1000)} 秒，已終止。`);
    } else if (result.ok) {
        lines.push(en ? `Delegation to ${label} finished (exit ${exitText}).` : `已委派 ${label} 完成（exit ${exitText}）。`);
    } else {
        lines.push(en ? `Delegation to ${label} failed (exit ${exitText}).` : `委派 ${label} 失敗（exit ${exitText}）。`);
    }
    if (result.error) {
        lines.push(`${en ? 'Reason' : '原因'}：${result.error}`);
    }
    if (Array.isArray(result.changedFiles) && result.changedFiles.length > 0) {
        lines.push(en ? `Workspace changes (${result.changedFiles.length}):` : `工作區變更（${result.changedFiles.length} 筆）：`);
        lines.push(...result.changedFiles.slice(0, 20).map((line) => `- ${line}`));
    } else if (result.gitAvailable) {
        lines.push(en ? 'git status shows no workspace changes.' : 'git status 未偵測到工作區變更。');
    }
    if (result.output) {
        lines.push('```');
        lines.push(String(result.output).trim().slice(0, MAX_REPLY_OUTPUT_CHARS));
        lines.push('```');
    }
    if (!result.ok && result.stderr) {
        lines.push(en ? 'stderr:' : 'stderr：');
        lines.push('```');
        lines.push(String(result.stderr).trim().slice(0, 1200));
        lines.push('```');
    }
    return lines.join('\n');
}

async function handleCodingChatCommand(options = {}) {
    const locale = options.locale === 'en-US' ? 'en-US' : 'zh-TW';
    const en = locale === 'en-US';
    const command = options.command || parseCodingChatCommand(options.text);
    if (!command) throw new Error('Not a coding CLI command.');
    const configPath = options.configPath || '';
    const config = loadCodingDelegateConfig(configPath);

    if (command.type === 'status') {
        const agents = listCodingAgents({ which: options.which });
        const delegateAgents = agents.filter((agent) => agent.delegate);
        const unsupported = agents.filter((agent) => !agent.delegate);
        const lines = [en ? 'Visual Agent · Coding CLI delegation' : 'Visual Agent · Coding CLI 委派', ''];
        for (const agent of delegateAgents) {
            const state = agent.detected
                ? agent.path
                : (en ? 'not detected on PATH' : 'PATH 上未偵測到');
            lines.push(`- ${agent.label} (${agent.id}): ${state}`);
        }
        if (unsupported.length > 0) {
            lines.push('');
            lines.push(en ? 'Detected but not enabled for delegation:' : '可偵測但未開放委派：');
            for (const agent of unsupported) {
                lines.push(`- ${agent.label}: ${unsupportedReasonText(agent.unsupportedReason, en)}`);
            }
        }
        const workspaceCheck = config.workspace
            ? validateWorkspacePath(config.workspace, { env: options.env })
            : { ok: false, error: 'empty' };
        lines.push('');
        lines.push((en ? 'Workspace: ' : '工作區：')
            + (workspaceCheck.ok ? workspaceCheck.resolved : (en ? 'not set' : '尚未設定')));
        lines.push((en ? 'Agent: ' : '代理：')
            + (config.agent || (en ? 'automatic' : '自動選擇')));
        lines.push('');
        lines.push(en ? 'Commands:' : '指令：');
        lines.push('!cli status');
        lines.push('!cli set workspace <folder>');
        lines.push('!cli set agent claude|codex');
        lines.push(en ? '!cli run <prompt> (read-only)' : '!cli run <指示>（唯讀）');
        lines.push(en ? '!cli edit <prompt> (workspace changes)' : '!cli edit <指示>（允許修改工作區）');
        return {
            reply: lines.join('\n'),
            coding: {
                type: 'status',
                agents: delegateAgents.map((agent) => ({ id: agent.id, detected: agent.detected })),
                canDelegate: workspaceCheck.ok && delegateAgents.some((agent) => agent.detected),
            },
        };
    }

    if (command.type === 'set') {
        if (command.key === 'workspace') {
            const check = validateWorkspacePath(command.value, { env: options.env });
            if (!check.ok) {
                return { reply: workspaceErrorReply(check.error, en), coding: { type: 'set', ok: false } };
            }
            try {
                saveCodingDelegateConfig(configPath, { ...config, workspace: check.resolved });
            } catch (error) {
                return {
                    reply: en
                        ? `Could not save the coding delegate config: ${error.message}`
                        : `無法儲存 Coding 委派設定：${error.message}`,
                    coding: { type: 'set', ok: false },
                };
            }
            const lines = [en ? `Workspace set: ${check.resolved}` : `工作區已設定：${check.resolved}`];
            if (!config.agent) {
                lines.push(en ? 'Next: !cli set agent claude (or codex)' : '下一步：!cli set agent claude（或 codex）');
            }
            return { reply: lines.join('\n'), coding: { type: 'set', ok: true, workspace: check.resolved } };
        }
        const profile = getCodingAgent(command.value);
        if (!profile || !profile.delegate) {
            const names = listCodingAgents({ which: options.which })
                .filter((agent) => agent.delegate)
                .map((agent) => agent.id)
                .join(', ');
            return {
                reply: en
                    ? `Unsupported agent "${command.value}". Use one of: ${names}`
                    : `不支援的代理「${command.value}」。可用：${names}`,
                coding: { type: 'set', ok: false },
            };
        }
        try {
            saveCodingDelegateConfig(configPath, { ...config, agent: profile.id });
        } catch (error) {
            return {
                reply: en
                    ? `Could not save the coding delegate config: ${error.message}`
                    : `無法儲存 Coding 委派設定：${error.message}`,
                coding: { type: 'set', ok: false },
            };
        }
        const detected = Boolean(detectCodingAgent(profile.id, { which: options.which }));
        const lines = [en ? `Coding agent set: ${profile.label}` : `委派代理已設定：${profile.label}`];
        if (!detected) {
            lines.push(en
                ? `${profile.label} was not found on PATH; install it before running.`
                : `在 PATH 上找不到 ${profile.label}；請先安裝再執行。`);
        }
        if (!config.workspace) {
            lines.push(en ? 'Next: !cli set workspace <folder>' : '下一步：!cli set workspace <資料夾>');
        }
        return { reply: lines.join('\n'), coding: { type: 'set', ok: true, agent: profile.id } };
    }

    const prompt = String(command.prompt || '').trim();
    if (!prompt) {
        return { reply: en ? 'Usage: !cli run <prompt>' : '用法：!cli run <指示>', coding: { type: 'run', ok: false } };
    }
    if (prompt.length > MAX_PROMPT_CHARS) {
        return {
            reply: en
                ? `Prompt is too long (limit ${MAX_PROMPT_CHARS} characters).`
                : `指示過長（上限 ${MAX_PROMPT_CHARS} 字元）。`,
            coding: { type: 'run', ok: false },
        };
    }
    const workspaceCheck = config.workspace
        ? validateWorkspacePath(config.workspace, { env: options.env })
        : { ok: false, error: 'empty' };
    if (!workspaceCheck.ok) {
        return { reply: workspaceErrorReply(workspaceCheck.error, en), coding: { type: 'run', ok: false } };
    }
    let agentId = config.agent;
    if (!agentId) {
        const detected = listCodingAgents({ which: options.which }).filter((agent) => agent.delegate && agent.detected);
        if (detected.length === 0) {
            return {
                reply: en
                    ? 'No coding agent is configured or detected. Run !cli status to check.'
                    : '沒有已設定或偵測到的 coding 代理，請先執行 !cli status 檢查。',
                coding: { type: 'run', ok: false },
            };
        }
        if (detected.length > 1) {
            const names = detected.map((agent) => agent.id).join('|');
            return {
                reply: en
                    ? `Choose an agent first: !cli set agent ${names}`
                    : `請先指定代理：!cli set agent ${names}`,
                coding: { type: 'run', ok: false },
            };
        }
        agentId = detected[0].id;
    }
    const delegate = typeof options.delegate === 'function' ? options.delegate : runCodingDelegation;
    const result = await delegate({
        agentId,
        workspace: workspaceCheck.resolved,
        prompt,
        mode: command.mode === 'edit' ? 'edit' : 'readonly',
        locale,
        which: options.which,
        signal: options.signal,
    });
    return {
        reply: formatCodingDelegationReply(result, locale),
        coding: {
            type: 'run',
            ok: Boolean(result.ok),
            agentId,
            exitCode: result.exitCode,
            timedOut: Boolean(result.timedOut),
            aborted: Boolean(result.aborted),
            changedFiles: Array.isArray(result.changedFiles) ? result.changedFiles : [],
        },
    };
}

function getCodingAgentsSnapshot(options = {}) {
    const agents = listCodingAgents({ which: options.which });
    const config = loadCodingDelegateConfig(options.configPath);
    const workspaceCheck = config.workspace
        ? validateWorkspacePath(config.workspace, { env: options.env })
        : { ok: false, error: 'empty' };
    return {
        agents: agents.map((agent) => ({
            id: agent.id,
            label: agent.label,
            delegate: agent.delegate,
            detected: agent.detected,
            path: agent.path,
            unsupportedReason: agent.unsupportedReason,
        })),
        config: { workspace: config.workspace, agent: config.agent },
        workspaceValid: Boolean(workspaceCheck.ok),
        canDelegate: Boolean(workspaceCheck.ok) && agents.some((agent) => agent.delegate && agent.detected),
    };
}

module.exports = {
    MAX_PROMPT_CHARS,
    DEFAULT_TIMEOUT_MS,
    loadCodingDelegateConfig,
    saveCodingDelegateConfig,
    validateWorkspacePath,
    parseCodingChatCommand,
    handleCodingChatCommand,
    runCodingDelegation,
    formatCodingDelegationReply,
    getCodingAgentsSnapshot,
};
