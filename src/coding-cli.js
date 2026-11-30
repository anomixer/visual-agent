'use strict';

const path = require('path');
const { spawnSync } = require('child_process');

const DETECTION_CACHE_TTL_MS = 60 * 1000;

// delegate:false 的 CLI 只陳列，不提供委派：
// gemini/qwen/copilot 的提示只能經 npm .cmd shim 以 argv 傳遞，無法安全引號化；
// opencode 的修改能力依賴它自己的設定檔，不在本專案的授權範圍內。
const CODING_AGENTS = [
    {
        id: 'claude',
        label: 'Claude Code',
        executable: 'claude',
        delegate: true,
        buildArgs(mode) {
            const args = ['-p', '--output-format', 'json'];
            if (mode === 'edit') args.push('--permission-mode', 'acceptEdits');
            return args;
        },
    },
    {
        id: 'codex',
        label: 'Codex CLI',
        executable: 'codex',
        delegate: true,
        // 提示一律經 stdin（`exec -`），argv 只放靜態參數，才能安全穿過 npm .cmd shim。
        buildArgs(mode) {
            return ['exec', '-', '--json', '--sandbox', mode === 'edit' ? 'workspace-write' : 'read-only'];
        },
    },
    { id: 'gemini', label: 'Gemini CLI', executable: 'gemini', delegate: false, unsupportedReason: 'prompt-argv' },
    { id: 'qwen', label: 'Qwen Code', executable: 'qwen', delegate: false, unsupportedReason: 'prompt-argv' },
    { id: 'copilot', label: 'GitHub Copilot CLI', executable: 'copilot', delegate: false, unsupportedReason: 'prompt-argv' },
    { id: 'opencode', label: 'OpenCode', executable: 'opencode', delegate: false, unsupportedReason: 'config-required' },
];

const detectionCache = new Map();

function defaultWhich(name) {
    const command = process.platform === 'win32' ? 'where.exe' : 'which';
    const result = spawnSync(command, [name], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    if (!result || result.error || result.status !== 0 || !result.stdout) return '';
    const lines = String(result.stdout).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const preferred = lines.find((line) => /\.(?:exe|cmd|bat)$/i.test(line));
    return preferred || lines[0] || '';
}

function detectExecutable(name, { which, now, forceRefresh }) {
    const cached = detectionCache.get(name);
    if (!forceRefresh && cached && now - cached.at < DETECTION_CACHE_TTL_MS) return cached.path;
    let resolved = '';
    try {
        resolved = String(which(name) || '').trim();
    } catch {
        resolved = '';
    }
    detectionCache.set(name, { path: resolved, at: now });
    return resolved;
}

function getCodingAgent(id) {
    const wanted = String(id || '').trim().toLowerCase();
    if (!wanted) return null;
    return CODING_AGENTS.find((agent) => agent.id === wanted) || null;
}

function listCodingAgents({ which = defaultWhich, now = Date.now, forceRefresh = false } = {}) {
    return CODING_AGENTS.map((agent) => {
        const resolved = detectExecutable(agent.executable, { which, now, forceRefresh });
        return {
            id: agent.id,
            label: agent.label,
            executable: agent.executable,
            delegate: Boolean(agent.delegate),
            unsupportedReason: agent.unsupportedReason || '',
            path: resolved,
            detected: Boolean(resolved),
        };
    });
}

function detectCodingAgent(id, options = {}) {
    const agent = getCodingAgent(id);
    if (!agent) return '';
    return detectExecutable(agent.executable, {
        which: options.which || defaultWhich,
        now: options.now || Date.now,
        forceRefresh: Boolean(options.forceRefresh),
    });
}

function buildCodingInvocation(profile, mode = 'readonly', resolvedPath = '') {
    if (!profile || typeof profile.buildArgs !== 'function') throw new Error('Coding agent profile is invalid.');
    if (!resolvedPath) throw new Error('Coding agent executable path is required.');
    const args = profile.buildArgs(mode === 'edit' ? 'edit' : 'readonly');
    const extension = path.extname(resolvedPath).toLowerCase();
    if (extension === '.cmd' || extension === '.bat') {
        return {
            file: process.env.ComSpec || 'cmd.exe',
            args: ['/d', '/s', '/c', `"${resolvedPath}" ${args.join(' ')}`],
        };
    }
    return { file: resolvedPath, args };
}

function resetCodingAgentDetection() {
    detectionCache.clear();
}

module.exports = {
    CODING_AGENTS,
    DETECTION_CACHE_TTL_MS,
    defaultWhich,
    getCodingAgent,
    listCodingAgents,
    detectCodingAgent,
    buildCodingInvocation,
    resetCodingAgentDetection,
};
