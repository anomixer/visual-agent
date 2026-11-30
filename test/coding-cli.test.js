'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const {
    CODING_AGENTS,
    DETECTION_CACHE_TTL_MS,
    getCodingAgent,
    listCodingAgents,
    detectCodingAgent,
    buildCodingInvocation,
    resetCodingAgentDetection,
} = require('../src/coding-cli');

function fakeWhich(paths) {
    const calls = [];
    const which = (name) => {
        calls.push(name);
        return paths[name] || '';
    };
    which.calls = calls;
    return which;
}

test('only claude and codex are enabled for delegation', () => {
    const enabled = CODING_AGENTS.filter((agent) => agent.delegate).map((agent) => agent.id);
    assert.deepEqual(enabled, ['claude', 'codex']);
    for (const agent of CODING_AGENTS) {
        if (agent.delegate) {
            assert.ok(!agent.unsupportedReason);
            continue;
        }
        assert.match(agent.unsupportedReason, /^(?:prompt-argv|config-required)$/);
    }
    assert.equal(getCodingAgent('GEMINI').id, 'gemini');
    assert.equal(getCodingAgent('unknown'), null);
    assert.equal(getCodingAgent(''), null);
});

test('detection results are cached for sixty seconds per executable', () => {
    resetCodingAgentDetection();
    const which = fakeWhich({ claude: 'C:\\tools\\claude.exe' });
    const start = 1_000_000;
    const first = listCodingAgents({ which, now: start });
    assert.equal(first.find((agent) => agent.id === 'claude').path, 'C:\\tools\\claude.exe');
    assert.equal(first.find((agent) => agent.id === 'codex').detected, false);
    assert.equal(which.calls.length, CODING_AGENTS.length);

    const second = listCodingAgents({ which, now: start + DETECTION_CACHE_TTL_MS - 1 });
    assert.equal(second.find((agent) => agent.id === 'claude').detected, true);
    assert.equal(which.calls.length, CODING_AGENTS.length, 'cached detection must not re-query where.exe');

    listCodingAgents({ which, now: start + DETECTION_CACHE_TTL_MS + 1 });
    assert.equal(which.calls.length, CODING_AGENTS.length * 2);
    listCodingAgents({ which, now: start + DETECTION_CACHE_TTL_MS + 2, forceRefresh: true });
    assert.equal(which.calls.length, CODING_AGENTS.length * 3);
});

test('detectCodingAgent returns an empty path for unknown or missing CLIs', () => {
    resetCodingAgentDetection();
    assert.equal(detectCodingAgent('unknown', { which: () => 'ignored' }), '');
    const which = fakeWhich({ codex: 'C:\\tools\\codex.cmd' });
    assert.equal(detectCodingAgent('codex', { which, now: 5 }), 'C:\\tools\\codex.cmd');
    assert.equal(detectCodingAgent('codex', { which: () => { throw new Error('probe failed'); }, now: 9_999_999 }), '');
});

test('claude and codex invocations stay read-only unless edit mode is explicit', () => {
    const claude = getCodingAgent('claude');
    const codex = getCodingAgent('codex');
    assert.deepEqual(buildCodingInvocation(claude, 'readonly', 'C:\\tools\\claude.exe'), {
        file: 'C:\\tools\\claude.exe',
        args: ['-p', '--output-format', 'json'],
    });
    assert.deepEqual(buildCodingInvocation(claude, 'edit', 'C:\\tools\\claude.exe').args, [
        '-p', '--output-format', 'json', '--permission-mode', 'acceptEdits',
    ]);
    assert.deepEqual(buildCodingInvocation(codex, 'readonly', 'C:\\tools\\codex.exe').args, [
        'exec', '-', '--json', '--sandbox', 'read-only',
    ]);
    assert.deepEqual(buildCodingInvocation(codex, 'edit', 'C:\\tools\\codex.exe').args, [
        'exec', '-', '--json', '--sandbox', 'workspace-write',
    ]);
});

test('cmd shims are launched through cmd.exe with quoted static arguments only', () => {
    const codex = getCodingAgent('codex');
    const invocation = buildCodingInvocation(codex, 'readonly', 'C:\\Users\\USER\\AppData\\Roaming\\npm\\codex.cmd');
    assert.equal(invocation.file, process.env.ComSpec || 'cmd.exe');
    assert.deepEqual(invocation.args.slice(0, 3), ['/d', '/s', '/c']);
    assert.equal(
        invocation.args[3],
        `"C:\\Users\\USER\\AppData\\Roaming\\npm\\codex.cmd" exec - --json --sandbox read-only`,
    );
});

test('buildCodingInvocation rejects a missing profile or executable path', () => {
    const claude = getCodingAgent('claude');
    assert.throws(() => buildCodingInvocation(null, 'readonly', 'C:\\tools\\claude.exe'), /profile is invalid/);
    assert.throws(() => buildCodingInvocation(claude, 'readonly', ''), /executable path is required/);
    assert.ok(path.isAbsolute('C:\\tools\\claude.exe'));
});
