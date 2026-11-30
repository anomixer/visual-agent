'use strict';
// tasks.json 可被手動編輯、舊版匯入或從其他機器複製；loadTasks() 原本原樣信任內容。
// 單一 null/字串/陣列元素或缺少 id/title 的物件，就會讓 /api/todo 與 /api/chat 任務上下文永久 500。
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { once } = require('node:events');
const { test } = require('node:test');
const { createChatHarness } = require('./helpers/chat-harness');

const TASKS_RELATIVE = path.join('appdata', 'visual-agent', 'tasks.json');
const RUN_LOG_RELATIVE = path.join('appdata', 'visual-agent', 'running-task.jsonl');
const TASKS_PATH = (harness) => path.join(harness.sandboxRoot, TASKS_RELATIVE);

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

async function startHarness(t, { tasks, raw, extraSeedFiles = {}, initialReadFailure = null } = {}) {
    const seeded = raw !== undefined
        ? raw
        : JSON.stringify({ todoList: tasks, exportedAt: '2026-10-29T00:00:00.000Z' }, null, 2);
    const harness = createChatHarness({
        seedFiles: { [TASKS_RELATIVE]: seeded, ...extraSeedFiles },
        initialReadFailure,
    });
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
    return { harness, port, token: meta.body.localApiToken, seeded };
}

const DONE_LOGS = [{ level: 'success', message: 'finished before the restart', timestamp: '2026-10-29T00:00:09.000Z' }];

function task(overrides) {
    return {
        id: 'load-task',
        title: 'Synthetic load task',
        skillId: 'load_fixture_sop',
        action: 'install',
        category: 'Test',
        status: 'pending',
        progress: 0,
        logs: [],
        createdAt: '2026-10-29T00:00:00.000Z',
        completedAt: null,
        ...overrides,
    };
}

const VALID_PENDING = task({});
const VALID_DONE = task({ id: 'load-done-task', status: 'success', progress: 100, logs: DONE_LOGS, completedAt: '2026-10-29T00:00:09.000Z' });

test('unusable persisted entries are dropped before endpoints consume the list', async (t) => {
    const duplicate = task({ title: 'Duplicate copy that must be ignored' });
    const missingTitle = { id: 'load-no-title', status: 'pending', progress: 0, logs: [] };
    const blankId = { id: '   ', title: 'Blank id task', status: 'pending', progress: 0, logs: [] };
    const { harness, port, token } = await startHarness(t, {
        tasks: [null, 'oops', 42, [], VALID_PENDING, duplicate, missingTitle, blankId, VALID_DONE],
    });
    harness.setReplies(['ok', 'ok']);

    const list = await request(port, 'GET', '/api/todo', { token });
    assert.equal(list.status, 200, JSON.stringify(list.body));
    assert.deepEqual(list.body.todoList.map((entry) => entry.id), ['load-task', 'load-done-task'],
        'only the first copy of a duplicated id survives and unusable entries are dropped');
    assert.equal(list.body.todoList[0].title, VALID_PENDING.title, 'the kept task must not be replaced by the duplicate');

    const detail = await request(port, 'GET', '/api/task/load-done-task/status', { token });
    assert.equal(detail.status, 200);
    assert.deepEqual(detail.body.task.logs, DONE_LOGS, 'valid task data is preserved verbatim');

    const chat = await request(port, 'POST', '/api/chat', {
        token,
        body: { message: 'ping', locale: 'en-US', localChatSessionId: 'load-sanitize-chat' },
    });
    assert.equal(chat.status, 200, JSON.stringify(chat.body));
    assert.equal(chat.body.success, true);

    const onDisk = JSON.parse(harness.getFiles()[TASKS_PATH(harness)]);
    assert.deepEqual(onDisk.todoList.map((entry) => entry.id), ['load-task', 'load-done-task'],
        'the repaired list is persisted so the next startup is already clean');
});

test('a non-array todoList is repaired to an empty list', async (t) => {
    for (const raw of ['{"todoList":{"id":"not-an-array"}}', '{"todoList":"broken"}']) {
        const { harness, port, token } = await startHarness(t, { raw });
        const list = await request(port, 'GET', '/api/todo', { token });
        assert.equal(list.status, 200, JSON.stringify(list.body));
        assert.deepEqual(list.body.todoList, []);
        const onDisk = JSON.parse(harness.getFiles()[TASKS_PATH(harness)]);
        assert.deepEqual(onDisk.todoList, [], `non-array source (${raw}) must be persisted as an empty list`);
    }
});

test('a missing todoList key is treated as an empty list without rewriting the file', async (t) => {
    const raw = '{"exportedAt":"2026-10-29T00:00:00.000Z"}';
    const { harness, port, token } = await startHarness(t, { raw });
    const list = await request(port, 'GET', '/api/todo', { token });
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.todoList, []);
    assert.equal(harness.getFiles()[TASKS_PATH(harness)], raw, 'an absent key is not corruption; leave the file alone');
});

test('a healthy task file is still not rewritten on startup', async (t) => {
    const { harness, port, token, seeded } = await startHarness(t, { tasks: [VALID_PENDING, VALID_DONE] });
    const list = await request(port, 'GET', '/api/todo', { token });
    assert.deepEqual(list.body.todoList.map((entry) => entry.id), ['load-task', 'load-done-task']);
    assert.equal(harness.getFiles()[TASKS_PATH(harness)], seeded, 'sanitizing must not touch valid data');
});

test('invalid entries are dropped from memory even when the recovery sidecar is unreadable', async (t) => {
    const RUNNING = task({ id: 'load-running', status: 'running', progress: 40 });
    const runLog = JSON.stringify({
        taskId: 'load-running', progress: 55,
        entry: { level: 'info', message: 'recovery entry', timestamp: '2026-10-29T00:00:05.000Z' },
    }) + '\n';
    const { harness, port, token, seeded } = await startHarness(t, {
        tasks: [null, RUNNING, VALID_DONE],
        extraSeedFiles: { [RUN_LOG_RELATIVE]: runLog },
        initialReadFailure: (file) => String(file).endsWith('running-task.jsonl')
            ? Object.assign(new Error('EACCES: locked'), { code: 'EACCES' })
            : null,
    });

    const list = await request(port, 'GET', '/api/todo', { token });
    assert.equal(list.status, 200, JSON.stringify(list.body));
    assert.deepEqual(list.body.todoList.map((entry) => entry.id), ['load-running', 'load-done-task'],
        'unusable entries must not be served to the UI');
    assert.equal(list.body.todoList[0].status, 'running', 'phase-70 semantics: an unreadable sidecar still blocks reconcile');
    assert.equal(harness.getFiles()[TASKS_PATH(harness)], seeded,
        'an unreadable recovery sidecar must keep the original task bytes for the retry');
});