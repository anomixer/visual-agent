'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const { resetCodingAgentDetection } = require('../src/coding-cli');
const {
    loadCodingDelegateConfig,
    saveCodingDelegateConfig,
    validateWorkspacePath,
    parseCodingChatCommand,
    handleCodingChatCommand,
    runCodingDelegation,
    formatCodingDelegationReply,
    getCodingAgentsSnapshot,
} = require('../src/coding-delegate');

function tempDir(t, prefix = 'visual-agent-coding-') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

function fakeChild(pid = 7777) {
    const child = new EventEmitter();
    child.pid = pid;
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdin = {
        ended: null,
        on() {},
        end(data, encoding) { this.ended = { data, encoding }; },
    };
    child.killed = false;
    child.kill = () => { child.killed = true; };
    return child;
}

// git 先跑（before），CLI 之後，再跑一次 git（after）。
function createSpawnRecorder(gitOutputs, cliScript) {
    const calls = [];
    let gitIndex = 0;
    const spawnImpl = (file, args, options) => {
        calls.push({ file, args: args.slice(), options });
        const child = fakeChild();
        setImmediate(() => {
            if (file === 'git') {
                const output = gitOutputs[gitIndex] || '';
                gitIndex += 1;
                if (output) child.stdout.emit('data', output);
                child.emit('close', 0);
                return;
            }
            if (cliScript) cliScript(child, { file, args, options });
        });
        return child;
    };
    spawnImpl.calls = calls;
    return spawnImpl;
}

function claudeWhich(cliPath = 'C:\\tools\\claude.exe') {
    return (name) => (name === 'claude' ? cliPath : '');
}

test('parseCodingChatCommand recognizes status, set, run and edit forms', () => {
    assert.equal(parseCodingChatCommand('hello'), null);
    assert.equal(parseCodingChatCommand('!clix run foo'), null);
    assert.deepEqual(parseCodingChatCommand('!cli'), { type: 'status' });
    assert.deepEqual(parseCodingChatCommand('  !CLI  '), { type: 'status' });
    assert.deepEqual(parseCodingChatCommand('!cli status'), { type: 'status' });
    assert.deepEqual(parseCodingChatCommand('!cli set workspace C:\\dev\\repo'), {
        type: 'set', key: 'workspace', value: 'C:\\dev\\repo',
    });
    assert.deepEqual(parseCodingChatCommand('!cli set agent claude'), {
        type: 'set', key: 'agent', value: 'claude',
    });
    assert.deepEqual(parseCodingChatCommand('!cli run fix the tests'), {
        type: 'run', mode: 'readonly', prompt: 'fix the tests',
    });
    assert.deepEqual(parseCodingChatCommand('!cli edit add a retry'), {
        type: 'run', mode: 'edit', prompt: 'add a retry',
    });
    assert.deepEqual(parseCodingChatCommand('!cli summarize the repo'), {
        type: 'run', mode: 'readonly', prompt: 'summarize the repo',
    });
});

test('validateWorkspacePath rejects empty, UNC, relative, missing, file, drive-root and protected paths', (t) => {
    const dir = tempDir(t);
    const file = path.join(dir, 'file.txt');
    fs.writeFileSync(file, 'x');
    const env = { SystemRoot: 'C:\\Windows', ProgramFiles: 'C:\\Program Files' };
    const check = (value) => validateWorkspacePath(value, { env });

    assert.equal(check('').error, 'empty');
    assert.equal(check('   ').error, 'empty');
    assert.equal(check('\\\\server\\share').error, 'unc');
    assert.equal(check('relative\\folder').error, 'relative');
    assert.equal(check(path.join(dir, 'missing-subdir')).error, 'missing');
    assert.equal(check(file).error, 'not-directory');
    assert.equal(check('C:\\').error, 'drive-root');
    assert.equal(check('C:\\Windows\\System32').error, 'protected');
    assert.equal(check('C:\\Program Files\\App').error, 'protected');

    const ok = check(dir);
    assert.equal(ok.ok, true);
    assert.equal(ok.resolved, path.resolve(dir));
});

test('coding delegate config normalizes unknown keys and writes atomically', (t) => {
    const dir = tempDir(t);
    const configPath = path.join(dir, 'coding-delegate.json');
    assert.deepEqual(loadCodingDelegateConfig(configPath), { version: 1, workspace: '', agent: '' });

    const saved = saveCodingDelegateConfig(configPath, {
        workspace: `  ${dir}  `, agent: ' CLArDE ', extra: 'ignored', note: 42,
    });
    assert.deepEqual(saved, { version: 1, workspace: path.resolve(dir), agent: 'clarde' });
    assert.deepEqual(JSON.parse(fs.readFileSync(configPath, 'utf8')), saved);
    assert.deepEqual(fs.readdirSync(dir), ['coding-delegate.json']);

    fs.writeFileSync(configPath, JSON.stringify({ workspace: 42, agent: ['x'] }), 'utf8');
    assert.deepEqual(loadCodingDelegateConfig(configPath), { version: 1, workspace: '', agent: '' });
});

test('coding delegate config failure leaves the previous file and no temp behind', (t) => {
    const dir = tempDir(t);
    const configPath = path.join(dir, 'coding-delegate.json');
    saveCodingDelegateConfig(configPath, { workspace: dir, agent: 'claude' });
    const before = fs.readFileSync(configPath, 'utf8');

    fs.mkdirSync(`${configPath}.${process.pid}.tmp`);
    assert.throws(() => saveCodingDelegateConfig(configPath, { workspace: dir, agent: 'codex' }));
    assert.equal(fs.readFileSync(configPath, 'utf8'), before);
    fs.rmSync(`${configPath}.${process.pid}.tmp`, { recursive: true, force: true });

    const dirAsFile = path.join(dir, 'blocked.json');
    fs.mkdirSync(dirAsFile);
    assert.throws(() => saveCodingDelegateConfig(dirAsFile, { workspace: dir, agent: 'codex' }));
    assert.equal(fs.existsSync(`${dirAsFile}.${process.pid}.tmp`), false);
    saveCodingDelegateConfig(configPath, { workspace: dir, agent: 'codex' });
    assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).agent, 'codex');
});

test('runCodingDelegation sends the prompt over stdin and reports the git diff', async (t) => {
    resetCodingAgentDetection();
    const workspace = tempDir(t);
    const spawnImpl = createSpawnRecorder(['', ' M src/a.js\n?? b.txt\n'], (child) => {
        child.stdout.emit('data', JSON.stringify({ result: 'Refactored the parser.' }));
        child.stderr.emit('data', 'warning: none\n');
        child.emit('close', 0);
    });
    const result = await runCodingDelegation({
        agentId: 'claude', workspace, prompt: 'wrap the parser in a class',
        which: claudeWhich(), spawnImpl, env: {},
    });

    assert.equal(result.ok, true);
    assert.equal(result.error, '');
    assert.equal(result.exitCode, 0);
    assert.equal(result.mode, 'readonly');
    assert.equal(result.output, 'Refactored the parser.');
    assert.equal(result.stderr, 'warning: none\n');
    assert.deepEqual(result.changedFiles, ['M src/a.js', '?? b.txt']);
    assert.equal(result.gitAvailable, true);

    const cliCall = spawnImpl.calls.find((call) => call.file === 'C:\\tools\\claude.exe');
    assert.ok(cliCall, 'resolved claude.exe must be spawned directly');
    assert.deepEqual(cliCall.args, ['-p', '--output-format', 'json']);
    assert.equal(cliCall.options.cwd, path.resolve(workspace));
    assert.equal(cliCall.options.windowsHide, true);
    assert.equal(cliCall.options.stdio[0], 'pipe');
});

test('codex is delegated through its cmd shim with a read-only sandbox', async (t) => {
    resetCodingAgentDetection();
    const workspace = tempDir(t);
    const cliPath = 'C:\\Users\\USER\\AppData\\Roaming\\npm\\codex.cmd';
    const spawnImpl = createSpawnRecorder(['', ''], (child) => {
        child.stdout.emit('data', '{"type":"turn.started"}\n');
        child.stdout.emit('data', '{"type":"item.completed","item":{"type":"agent_message","text":"Fixed the failing test."}}\n');
        child.emit('close', 0);
    });
    const result = await runCodingDelegation({
        agentId: 'codex', workspace, prompt: 'fix the failing test',
        which: (name) => (name === 'codex' ? cliPath : ''), spawnImpl, env: {},
    });

    assert.equal(result.ok, true);
    assert.equal(result.output, 'Fixed the failing test.');
    const cliCall = spawnImpl.calls.find((call) => call.file !== 'git' && call.file !== 'taskkill.exe');
    assert.equal(cliCall.file, process.env.ComSpec || 'cmd.exe');
    assert.deepEqual(cliCall.args.slice(0, 3), ['/d', '/s', '/c']);
    assert.match(cliCall.args[3], /codex\.cmd" exec - --json --sandbox read-only$/);
});

test('nonzero exits and error events become readable failures', async (t) => {
    resetCodingAgentDetection();
    const workspace = tempDir(t);
    const failing = createSpawnRecorder(['', ''], (child) => {
        child.stderr.emit('data', 'boom\n');
        child.emit('close', 2);
    });
    const bad = await runCodingDelegation({ agentId: 'claude', workspace, prompt: 'x', which: claudeWhich(), spawnImpl: failing, env: {} });
    assert.equal(bad.ok, false);
    assert.equal(bad.exitCode, 2);
    assert.equal(bad.error, 'Exited with code 2.');
    assert.equal(bad.stderr, 'boom\n');

    resetCodingAgentDetection();
    const erroring = createSpawnRecorder(['', ''], (child) => {
        child.emit('error', new Error('spawn ENOENT'));
    });
    const errored = await runCodingDelegation({ agentId: 'claude', workspace, prompt: 'x', which: claudeWhich(), spawnImpl: erroring, env: {} });
    assert.equal(errored.ok, false);
    assert.equal(errored.error, 'spawn ENOENT');
});

test('timeouts terminate the process tree and are reported', async (t) => {
    resetCodingAgentDetection();
    const workspace = tempDir(t);
    const spawnImpl = createSpawnRecorder(['', ''], () => {});
    const result = await runCodingDelegation({
        agentId: 'claude', workspace, prompt: 'x', which: claudeWhich(), spawnImpl, timeoutMs: 1000, env: {},
    });

    assert.equal(result.ok, false);
    assert.equal(result.timedOut, true);
    assert.equal(result.error, 'Timed out after 1s.');
    const killCall = spawnImpl.calls.find((call) => call.file === 'taskkill.exe');
    assert.deepEqual(killCall.args, ['/PID', '7777', '/T', '/F']);
    assert.equal(killCall.options.windowsHide, true);
});

test('aborting the signal terminates the in-flight CLI', async (t) => {
    resetCodingAgentDetection();
    const workspace = tempDir(t);
    const spawnImpl = createSpawnRecorder(['', ''], () => {});
    const controller = new AbortController();
    const pending = runCodingDelegation({
        agentId: 'claude', workspace, prompt: 'x', which: claudeWhich(), spawnImpl, signal: controller.signal, env: {},
    });
    setTimeout(() => controller.abort(), 20);
    const result = await pending;

    assert.equal(result.ok, false);
    assert.equal(result.aborted, true);
    assert.equal(result.error, 'Stopped by the user.');
    assert.ok(spawnImpl.calls.some((call) => call.file === 'taskkill.exe'));
});

test('delegation refuses invalid agents, prompts and workspaces without spawning', async (t) => {
    resetCodingAgentDetection();
    const workspace = tempDir(t);
    const file = path.join(workspace, 'file.txt');
    fs.writeFileSync(file, 'x');
    const spawnImpl = createSpawnRecorder(['', ''], () => {});

    assert.match((await runCodingDelegation({ agentId: 'nope', workspace, prompt: 'x', which: claudeWhich(), spawnImpl, env: {} })).error, /Unknown coding agent/);
    assert.match((await runCodingDelegation({ agentId: 'gemini', workspace, prompt: 'x', which: claudeWhich(), spawnImpl, env: {} })).error, /not enabled/);
    assert.match((await runCodingDelegation({ agentId: 'claude', workspace, prompt: '  ', which: claudeWhich(), spawnImpl, env: {} })).error, /Prompt is empty/);
    assert.match((await runCodingDelegation({ agentId: 'claude', workspace, prompt: 'x'.repeat(16001), which: claudeWhich(), spawnImpl, env: {} })).error, /exceeds 16000 characters/);
    assert.match((await runCodingDelegation({ agentId: 'claude', workspace: file, prompt: 'x', which: claudeWhich(), spawnImpl, env: {} })).error, /Workspace rejected: not-directory/);
    assert.match((await runCodingDelegation({
        agentId: 'claude', workspace, prompt: 'x', which: () => '', spawnImpl, env: {},
    })).error, /was not found on PATH/);

    const abortedController = new AbortController();
    abortedController.abort();
    const aborted = await runCodingDelegation({
        agentId: 'claude', workspace, prompt: 'x', which: claudeWhich(), spawnImpl, signal: abortedController.signal, env: {},
    });
    assert.equal(aborted.aborted, true);
    assert.equal(spawnImpl.calls.length, 0);
});

test('formatted replies are localized and surface changes plus stderr', () => {
    const ok = formatCodingDelegationReply({
        agent: { id: 'claude', label: 'Claude Code' }, ok: true, exitCode: 0,
        output: 'done', stderr: '', changedFiles: ['M a.js'], gitAvailable: true, timeoutMs: 900000,
    }, 'zh-TW');
    assert.match(ok, /已委派 Claude Code 完成（exit 0）/);
    assert.match(ok, /工作區變更（1 筆）/);
    assert.match(ok, /- M a\.js/);

    const failed = formatCodingDelegationReply({
        agent: { id: 'codex', label: 'Codex CLI' }, ok: false, exitCode: 3,
        output: '', stderr: 'denied', changedFiles: [], gitAvailable: true, error: 'Exited with code 3.',
    }, 'en-US');
    assert.match(failed, /Delegation to Codex CLI failed \(exit 3\)/);
    assert.match(failed, /git status shows no workspace changes/);
    assert.match(failed, /stderr:/);
    assert.match(failed, /denied/);

    const timedOut = formatCodingDelegationReply({
        agent: { id: 'claude', label: 'Claude Code' }, ok: false, timedOut: true,
        timeoutMs: 20000, changedFiles: [],
    }, 'zh-TW');
    assert.match(timedOut, /超過 20 秒，已終止/);
});

test('!cli status lists delegation-capable CLIs and the configured workspace', async (t) => {
    resetCodingAgentDetection();
    const dir = tempDir(t);
    const configPath = path.join(dir, 'coding-delegate.json');
    const status = await handleCodingChatCommand({
        text: '!cli', configPath, locale: 'zh-TW', which: claudeWhich(), env: {},
    });
    assert.match(status.reply, /Claude Code \(claude\): C:\\tools\\claude\.exe/);
    assert.match(status.reply, /Codex CLI \(codex\): PATH 上未偵測到/);
    assert.match(status.reply, /Gemini CLI/);
    assert.match(status.reply, /!cli set workspace <folder>/);
    assert.equal(status.coding.type, 'status');
    assert.equal(status.coding.canDelegate, false);

    saveCodingDelegateConfig(configPath, { workspace: dir, agent: 'claude' });
    const ready = await handleCodingChatCommand({ text: '!cli status', configPath, which: claudeWhich(), env: {} });
    assert.equal(ready.coding.canDelegate, true);
    assert.match(ready.reply, new RegExp(`工作區：${path.resolve(dir).replace(/\\/g, '\\\\')}`));
});

test('!cli set validates values and persists them', async (t) => {
    resetCodingAgentDetection();
    const dir = tempDir(t);
    const configPath = path.join(dir, 'coding-delegate.json');

    const relative = await handleCodingChatCommand({ text: '!cli set workspace somewhere', configPath, which: claudeWhich(), env: {} });
    assert.match(relative.reply, /工作區必須是絕對路徑/);
    assert.equal(fs.existsSync(configPath), false);

    const saved = await handleCodingChatCommand({ text: `!cli set workspace ${dir}`, configPath, locale: 'en-US', which: claudeWhich(), env: {} });
    assert.match(saved.reply, /Workspace set:/);
    assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).workspace, path.resolve(dir));

    const unsupported = await handleCodingChatCommand({ text: '!cli set agent gemini', configPath, which: claudeWhich(), env: {} });
    assert.match(unsupported.reply, /不支援的代理/);
    assert.match(unsupported.reply, /claude, codex/);

    const missing = await handleCodingChatCommand({ text: '!cli set agent codex', configPath, which: () => '', env: {} });
    assert.match(missing.reply, /在 PATH 上找不到 Codex CLI/);
    assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).agent, 'codex');
});

test('!cli run delegates with the configured workspace and agent', async (t) => {
    resetCodingAgentDetection();
    const dir = tempDir(t);
    const configPath = path.join(dir, 'coding-delegate.json');
    saveCodingDelegateConfig(configPath, { workspace: dir, agent: 'claude' });
    const calls = [];
    const delegate = async (options) => {
        calls.push(options);
        return {
            agent: { id: 'claude', label: 'Claude Code' }, ok: true, exitCode: 0,
            output: 'All green.', stderr: '', changedFiles: ['M test/a.js'], gitAvailable: true, timeoutMs: 0,
        };
    };

    const run = await handleCodingChatCommand({
        text: '!cli run make the tests pass', configPath, locale: 'zh-TW', which: claudeWhich(), env: {}, delegate,
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].agentId, 'claude');
    assert.equal(calls[0].workspace, path.resolve(dir));
    assert.equal(calls[0].prompt, 'make the tests pass');
    assert.equal(calls[0].mode, 'readonly');
    assert.match(run.reply, /已委派 Claude Code 完成/);
    assert.equal(run.coding.ok, true);

    await handleCodingChatCommand({ text: '!cli edit rename the module', configPath, which: claudeWhich(), env: {}, delegate });
    assert.equal(calls[1].mode, 'edit');

    const noConfig = path.join(dir, 'missing-config.json');
    const unset = await handleCodingChatCommand({ text: '!cli run do it', configPath: noConfig, which: claudeWhich(), env: {}, delegate });
    assert.match(unset.reply, /請先設定工作區/);
    assert.equal(calls.length, 2);
});

test('!cli run auto-selects a single detected agent and refuses ambiguity', async (t) => {
    resetCodingAgentDetection();
    const dir = tempDir(t);
    const configPath = path.join(dir, 'coding-delegate.json');
    saveCodingDelegateConfig(configPath, { workspace: dir, agent: '' });
    const calls = [];
    const delegate = async (options) => {
        calls.push(options);
        return { agent: { id: options.agentId, label: options.agentId }, ok: true, exitCode: 0, output: '', changedFiles: [], gitAvailable: false, timeoutMs: 0 };
    };

    const auto = await handleCodingChatCommand({ text: '!cli run go', configPath, which: claudeWhich(), env: {}, delegate });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].agentId, 'claude');
    assert.equal(auto.coding.agentId, 'claude');

    resetCodingAgentDetection();
    const both = await handleCodingChatCommand({
        text: '!cli run go', configPath,
        which: (name) => (name === 'claude' ? 'C:\\tools\\claude.exe' : (name === 'codex' ? 'C:\\tools\\codex.cmd' : '')),
        env: {}, delegate,
    });
    assert.match(both.reply, /請先指定代理：!cli set agent claude\|codex/);
    assert.equal(calls.length, 1);
});

test('getCodingAgentsSnapshot reports detection and readiness', (t) => {
    resetCodingAgentDetection();
    const dir = tempDir(t);
    const configPath = path.join(dir, 'coding-delegate.json');
    assert.equal(getCodingAgentsSnapshot({ which: claudeWhich(), configPath, env: {} }).canDelegate, false);

    saveCodingDelegateConfig(configPath, { workspace: dir, agent: '' });
    const ready = getCodingAgentsSnapshot({ which: claudeWhich(), configPath, env: {} });
    assert.equal(ready.agents.length, 6);
    assert.equal(ready.workspaceValid, true);
    assert.equal(ready.canDelegate, true);
    assert.deepEqual(ready.config, { workspace: path.resolve(dir), agent: '' });

    saveCodingDelegateConfig(configPath, { workspace: path.join(dir, 'missing'), agent: '' });
    assert.equal(getCodingAgentsSnapshot({ which: claudeWhich(), configPath, env: {} }).canDelegate, false);
});
