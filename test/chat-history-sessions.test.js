'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { test } = require('node:test');
const { createChatHarness } = require('./helpers/chat-harness');

const SESSION = 'history-session-7f3c21';
const trapped = () => ({ toString: 1, valueOf: 2 });
const reportedSources = new Set();

async function setup(t) {
    const harness = createChatHarness();
    const sourceHash = harness.sourceHashes[path.join('src', 'server.js')];
    if (!reportedSources.has(sourceHash)) {
        t.diagnostic(`Loaded actual src/server.js SHA256 ${sourceHash}`);
        reportedSources.add(sourceHash);
    }
    let server;
    t.after(async () => {
        try {
            if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
        } finally {
            harness.dispose();
            harness.assertSafe();
        }
    });
    server = harness.app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
    });
    let token = '';
    async function request(method, route, body, headers = {}) {
        const payload = body === undefined ? null : JSON.stringify(body);
        return new Promise((resolve, reject) => {
            const req = http.request({
                host: '127.0.0.1', port: server.address().port, path: route, method,
                agent: false,
                headers: {
                    Host: '127.0.0.1:3210',
                    ...(token ? { 'X-Visual-Agent-Token': token } : {}),
                    ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
                    ...headers,
                },
            }, (res) => {
                let raw = '';
                res.setEncoding('utf8');
                res.on('data', (chunk) => { raw += chunk; });
                res.on('error', reject);
                res.on('end', () => {
                    try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
                    catch { reject(new Error(`Non-JSON ${res.statusCode} from ${route}: ${raw.slice(0, 300)}`)); }
                });
            });
            req.setTimeout(10000, () => req.destroy(new Error(`Timed out: ${route}`)));
            req.on('error', reject);
            req.end(payload);
        });
    }
    const meta = await request('GET', '/api/meta');
    assert.equal(meta.status, 200);
    assert.equal(meta.body.success, true);
    token = meta.body.localApiToken;
    assert.ok(token, 'Fetch the real middleware token via /api/meta, never bypass authentication');
    const chat = (body = {}) => request('POST', '/api/chat', {
        message: 'ping', locale: 'en-US', localChatSessionId: SESSION, ...body,
    });
    return { harness, request, chat };
}

function success(response) {
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.success, true, JSON.stringify(response.body));
    return response.body;
}

test('non-string chat metadata cannot throw before the request try-block', async (t) => {
    const client = await setup(t);
    client.harness.setReplies(Array(10).fill('ok'));

    const sessionTrap = await client.chat({ localChatSessionId: trapped() });
    success(sessionTrap);
    assert.equal(Object.hasOwn(client.harness.getState().histories, '[object Object]'), false,
        'a trapped session id must never become a Map key');

    const runTrap = await client.chat({ agentRunId: trapped() });
    success(runTrap);

    const approvalTrap = await client.request('POST', '/api/chat', { message: 'Confirm', approvedActionId: trapped() });
    assert.equal(approvalTrap.status, 403, JSON.stringify(approvalTrap.body));
    assert.equal(approvalTrap.body.success, false);
    assert.match(approvalTrap.body.error, /approval is invalid, expired, or already used/i);

    const approvalObject = await client.request('POST', '/api/chat', { message: 'Confirm', approvedActionId: { foo: 'bar' } });
    assert.equal(approvalObject.status, 403, JSON.stringify(approvalObject.body));

    const blankApproval = await client.chat({ message: 'ping', approvedActionId: '   ' });
    success(blankApproval);
});

test('client history is sanitized before intent inference and the LLM call', async (t) => {
    const client = await setup(t);
    client.harness.setReplies(['ok']);
    const history = [
        { role: 'user', content: trapped() },
        { role: trapped(), content: 'role trap' },
        { role: 'tool', content: 'tool-note' },
        { role: 'assistant', content: 42 },
    ];

    const body = success(await client.chat({ message: 'hello', history }));
    assert.equal(body.llmUsed, true);
    const sent = client.harness.llmCalls.at(-1).history;
    assert.deepEqual(sent.map((entry) => entry.role), ['user', 'user', 'user', 'assistant']);
    assert.deepEqual(sent.map((entry) => typeof entry.content), ['string', 'string', 'string', 'string']);
    assert.equal(sent[0].content, '{"toString":1,"valueOf":2}');
    assert.equal(sent[3].content, '42');
    const stored = client.harness.getState().histories[SESSION];
    assert.ok(Array.isArray(stored), 'sanitized history is stored, not the raw trap');
    for (const entry of stored) assert.equal(typeof entry.content, 'string');
});

test('an early fallback exit still bounds the retained history', async (t) => {
    const client = await setup(t);
    client.harness.setChatHook(async () => { throw new Error('LLM offline'); });
    const history = Array.from({ length: 20 }, (_, index) => ({
        role: index % 2 === 0 ? 'user' : 'assistant',
        content: `turn-${index}`,
    }));

    const body = success(await client.chat({ message: 'review the fixture', history }));
    assert.equal(body.llmUsed, false);
    const stored = client.harness.getState().histories[SESSION];
    assert.equal(stored.length, 6, 'retained turns stay bounded when the LLM path never runs');
    assert.equal(stored[0].content, 'turn-14');
    assert.equal(stored[5].content, 'turn-19');
});

test('the per-session history map is bounded with least-recently-used eviction', async (t) => {
    const client = await setup(t);
    client.harness.setReplies(Array.from({ length: 71 }, () => 'ok'));

    for (let index = 0; index < 70; index += 1) {
        success(await client.chat({ localChatSessionId: `cap-session-${index}` }));
    }
    let histories = client.harness.getState().histories;
    assert.equal(Object.keys(histories).length, 64, 'client-chosen session ids must not grow the map without bound');
    for (const index of [0, 1, 2, 3, 4, 5]) {
        assert.equal(Object.hasOwn(histories, `cap-session-${index}`), false, `cap-session-${index} should be evicted`);
    }
    assert.equal(Object.hasOwn(histories, 'cap-session-64'), true);
    assert.equal(Object.hasOwn(histories, 'cap-session-69'), true);

    success(await client.chat({ localChatSessionId: 'cap-session-64' }));
    histories = client.harness.getState().histories;
    assert.equal(Object.keys(histories).length, 64);
    assert.equal(Object.hasOwn(histories, 'cap-session-64'), true, 'touching a session refreshes its LRU position');
});