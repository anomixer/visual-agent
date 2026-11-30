'use strict';
// !cli 前門與 DELEGATE_CODE consent 路徑 — 真實 HTTP + 隔離 harness，子程序全以假模組取代。
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { test } = require('node:test');
const { createChatHarness } = require('./helpers/chat-harness');

function request(port, method, route, { token, body } = {}) {
    const payload = body === undefined ? '' : JSON.stringify(body);
    return new Promise((resolve, reject) => {
        const req = http.request({
            host: '127.0.0.1', port, path: route, method, agent: false,
            headers: {
                Host: '127.0.0.1:3210',
                ...(token ? { 'X-Visual-Agent-Token': token } : {}),
                ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
            },
        }, (res) => {
            let raw = '';
            res.setEncoding('utf8');
            res.on('data', (chunk) => { raw += chunk; });
            res.on('error', reject);
            res.on('end', () => {
                try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
                catch { reject(new Error(`Non-JSON ${res.statusCode} from ${route}: ${raw.slice(0, 200)}`)); }
            });
        });
        req.setTimeout(5000, () => req.destroy(new Error(`Timed out: ${route}`)));
        req.on('error', reject);
        req.end(payload);
    });
}

function createFakeCodingDelegate(state = {}) {
    const calls = { handle: [], run: [], format: [], snapshot: 0 };
    const parseCodingChatCommand = (text) => (/^!cli(?:\s|$)/i.test(String(text || '').trim())
        ? { type: 'run', mode: 'readonly', prompt: 'fake' }
        : null);
    return {
        calls,
        parseCodingChatCommand,
        async handleCodingChatCommand(options) {
            calls.handle.push(options);
            if (state.handleError) throw new Error(state.handleError);
            return { reply: 'FAKE-CLI-REPLY', coding: { type: 'run', ok: true } };
        },
        async runCodingDelegation(options) {
            calls.run.push(options);
            return state.runResult || {
                agent: { id: 'claude', label: 'Claude Code' },
                ok: true, exitCode: 0, output: 'did it', stderr: '',
                changedFiles: ['M a.js'], gitAvailable: true, error: '', timedOut: false, aborted: false,
            };
        },
        formatCodingDelegationReply(result, locale) {
            calls.format.push({ result, locale });
            return `FAKE-FMT:${result.ok ? 'OK' : 'FAIL'}:${result.error || ''}`;
        },
        getCodingAgentsSnapshot() {
            calls.snapshot += 1;
            return {
                agents: [], config: { workspace: '', agent: '' }, workspaceValid: false, canDelegate: false,
            };
        },
    };
}

async function startHarness(t, fake) {
    const harness = createChatHarness({ codingDelegate: fake || createFakeCodingDelegate() });
    const server = harness.app.listen(0, '127.0.0.1');
    t.after(async () => {
        try {
            await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
        } finally {
            harness.dispose();
            harness.assertSafe();
        }
    });
    await once(server, 'listening');
    const port = server.address().port;
    const meta = await request(port, 'GET', '/api/meta');
    assert.ok(meta.body.localApiToken, 'local API token should be available');
    return { harness, port, token: meta.body.localApiToken };
}

test('!cli is answered deterministically before any LLM or SOP work', async (t) => {
    const fake = createFakeCodingDelegate();
    const { harness, port, token } = await startHarness(t, fake);
    const response = await request(port, 'POST', '/api/chat', {
        token,
        body: { message: '!cli set workspace C:\\dev\\repo', localChatSessionId: 'coding-local' },
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.reply, 'FAKE-CLI-REPLY');
    assert.equal(response.body.llmUsed, false);
    assert.deepEqual(response.body.suggestions, []);
    assert.equal(response.body.task, false);
    assert.deepEqual(response.body.coding, { type: 'run', ok: true });
    assert.equal(harness.llmCalls.length, 0, 'the !cli front door must not call the LLM');
    assert.equal(fake.calls.handle.length, 1);
    assert.match(fake.calls.handle[0].configPath, /coding-delegate\.json$/);
    assert.ok(fake.calls.handle[0].signal, 'delegation must receive the chat abort signal');
});

test('ordinary chat still goes to the LLM and never the !cli handler', async (t) => {
    const fake = createFakeCodingDelegate();
    const { harness, port, token } = await startHarness(t, fake);
    harness.setReplies(['Here is a normal answer.']);
    const response = await request(port, 'POST', '/api/chat', {
        token,
        body: { message: 'hello there', localChatSessionId: 'coding-local' },
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.reply, 'Here is a normal answer.');
    assert.equal(fake.calls.handle.length, 0);
    assert.equal(harness.llmCalls.length, 1);
});

test('a failing !cli handler returns a readable error without crashing the request', async (t) => {
    const fake = createFakeCodingDelegate({ handleError: 'fixture boom' });
    const { port, token } = await startHarness(t, fake);
    const response = await request(port, 'POST', '/api/chat', {
        token,
        body: { message: '!cli run something', localChatSessionId: 'coding-local' },
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, false);
    assert.match(response.body.error, /fixture boom/);
});

test('DELEGATE_CODE requires consent and then delegates with the approved arguments', async (t) => {
    const fake = createFakeCodingDelegate();
    const { harness, port, token } = await startHarness(t, fake);
    harness.setReplies([
        'I can hand this to the coding CLI.\n[ACTION:DELEGATE_CODE cli="claude" workspace="C:\\dev\\repo" mode="readonly" prompt="fix the tests"]',
    ]);

    const first = await request(port, 'POST', '/api/chat', {
        token,
        body: { message: 'delegate this code change', localChatSessionId: 'coding-local', locale: 'en-US' },
    });
    assert.equal(first.status, 200);
    assert.equal(first.body.pendingActions.length, 1);
    const pending = first.body.pendingActions[0];
    assert.equal(pending.action, 'delegate_code');
    assert.equal(pending.cli, 'claude');
    assert.equal(pending.workspace, 'C:\\dev\\repo');
    assert.match(pending.description, /DELEGATE_CODE/);
    assert.match(first.body.reply, /confirmation/);
    assert.equal(fake.calls.run.length, 0, 'nothing may run before the user confirms');

    const approved = await request(port, 'POST', '/api/chat', {
        token,
        body: { approvedActionId: pending.id, localChatSessionId: 'coding-local', locale: 'en-US' },
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.success, true);
    assert.match(approved.body.reply, /FAKE-FMT:OK:/);
    assert.equal(fake.calls.run.length, 1);
    assert.equal(fake.calls.run[0].agentId, 'claude');
    assert.equal(fake.calls.run[0].workspace, 'C:\\dev\\repo');
    assert.equal(fake.calls.run[0].prompt, 'fix the tests');
    assert.equal(fake.calls.run[0].mode, 'readonly');
    assert.match(fake.calls.run[0].configPath, /coding-delegate\.json$/);
    assert.ok(fake.calls.run[0].signal);
    assert.equal(harness.llmCalls.length, 1, 'the approved request must not call the LLM again');
});

test('a failed approved delegation is reported as a readable reply, not an HTTP 500', async (t) => {
    const fake = createFakeCodingDelegate({
        runResult: {
            agent: { id: 'codex', label: 'Codex CLI' },
            ok: false, exitCode: null, output: '', stderr: '', changedFiles: [],
            gitAvailable: false, error: 'Workspace rejected: protected', timedOut: false, aborted: false,
        },
    });
    const { harness, port, token } = await startHarness(t, fake);
    harness.setReplies([
        '[ACTION:DELEGATE_CODE cli="codex" workspace="C:\\Windows" mode="edit" prompt="patch it"]',
    ]);

    const first = await request(port, 'POST', '/api/chat', {
        token,
        body: { message: 'change the workspace code', localChatSessionId: 'coding-fail', locale: 'en-US' },
    });
    const pending = first.body.pendingActions[0];
    assert.equal(pending.cli, 'codex');
    assert.equal(pending.workspace, 'C:\\Windows');

    const approved = await request(port, 'POST', '/api/chat', {
        token,
        body: { approvedActionId: pending.id, localChatSessionId: 'coding-fail', locale: 'en-US' },
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.success, true);
    assert.match(approved.body.reply, /FAKE-FMT:FAIL:Workspace rejected: protected/);
    assert.equal(fake.calls.run[0].mode, 'edit');
});

test('GET /api/coding/agents exposes the delegate snapshot', async (t) => {
    const fake = createFakeCodingDelegate();
    const { port, token } = await startHarness(t, fake);
    const response = await request(port, 'GET', '/api/coding/agents', { token });
    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.deepEqual(response.body.agents, []);
    assert.equal(response.body.canDelegate, false);
    assert.equal(fake.calls.snapshot, 1);
});
