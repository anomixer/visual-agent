'use strict';
// loadExperienceEntries() 逐檔容錯：單一無法讀取／stat 失敗的 exp-YYYYMMDD.md 不可讓 /api/exps 永久 500。
// 走真實 HTTP 與隔離 harness（in-memory fs），不觸碰使用者真實的 AppData。
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { once } = require('node:events');
const { test } = require('node:test');
const { createChatHarness } = require('./helpers/chat-harness');

const EXPS_DIR = 'appdata/visual-agent/exps';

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
                let parsed = null;
                try { parsed = JSON.parse(raw); } catch { /* 保留 raw 供斷言 */ }
                resolve({ status: res.statusCode, contentType: res.headers['content-type'] || '', raw, body: parsed });
            });
        });
        req.setTimeout(5000, () => req.destroy(new Error(`Timed out: ${route}`)));
        req.on('error', reject);
        req.end(payload);
    });
}

async function startHarness(t, options = {}) {
    const harness = createChatHarness(options);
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

// 一筆經驗條目的最小合法內容；title 內含可解析時間戳，供 loadExperienceEntries() 取用。
function expDoc(fileDate, timestamp, title, sopId) {
    return [
        `# Visual Agent Experience Log - ${fileDate}`,
        '',
        `## ${timestamp} - ${title}`,
        '',
        `- SOP ID: \`${sopId}\``,
        '- Outcome: success',
        '',
    ].join('\n');
}

const CHROME_DOC = () => expDoc('20261028', '2026-10-28T12:00:00.000Z', 'Installed Google Chrome', 'install_chrome');
const STEAM_DOC = () => expDoc('20261027', '2026-10-27T09:00:00.000Z', 'Installed Steam', 'install_steam');

function sopIds(res) {
    assert.equal(res.status, 200, `expected 200, got ${res.status} :: ${res.raw.slice(0, 200)}`);
    assert.ok(res.body, `expected JSON, got ${res.contentType} :: ${res.raw.slice(0, 160)}`);
    assert.equal(res.body.success, true);
    assert.ok(Array.isArray(res.body.entries), 'entries must be an array');
    return res.body.entries.map((entry) => entry.sopId);
}

test('healthy experience files load through /api/exps', async (t) => {
    const { port, token } = await startHarness(t, {
        seedFiles: { [`${EXPS_DIR}/exp-20261028.md`]: CHROME_DOC() },
    });

    const res = await request(port, 'GET', '/api/exps', { token });
    assert.equal(sopIds(res).join(','), 'install_chrome');
    const entry = res.body.entries[0];
    assert.equal(entry.fileName, 'exp-20261028.md');
    assert.match(entry.title, /Installed Google Chrome/);
    assert.equal(entry.updatedAt, '2026-10-28T12:00:00.000Z');
});

test('a directory masquerading as an experience file is skipped and healthy entries survive', async (t) => {
    const { port, token } = await startHarness(t, {
        seedFiles: { [`${EXPS_DIR}/exp-20261028.md`]: CHROME_DOC() },
        seedDirs: [`${EXPS_DIR}/exp-20260101.md`],
    });

    const res = await request(port, 'GET', '/api/exps', { token });
    assert.equal(sopIds(res).join(','), 'install_chrome', 'only the healthy file should be returned');
});

test('an unreadable experience file is skipped and healthy entries survive', async (t) => {
    const { harness, port, token } = await startHarness(t, {
        seedFiles: {
            [`${EXPS_DIR}/exp-20261028.md`]: CHROME_DOC(),
            [`${EXPS_DIR}/exp-20261027.md`]: STEAM_DOC(),
        },
    });
    harness.failReads((file) => (path.basename(file) === 'exp-20261027.md'
        ? Object.assign(new Error('EACCES: permission denied, open'), { code: 'EACCES' })
        : null));

    const res = await request(port, 'GET', '/api/exps', { token });
    assert.equal(sopIds(res).join(','), 'install_chrome', 'the unreadable file must not drop the readable one');
});

test('a stat failure on one experience file is skipped and healthy entries survive', async (t) => {
    const { harness, port, token } = await startHarness(t, {
        seedFiles: {
            [`${EXPS_DIR}/exp-20261028.md`]: CHROME_DOC(),
            [`${EXPS_DIR}/exp-20261027.md`]: STEAM_DOC(),
        },
    });
    harness.failStats((file) => (path.basename(file) === 'exp-20261027.md'
        ? Object.assign(new Error('EPERM: operation not permitted, stat'), { code: 'EPERM' })
        : null));

    const res = await request(port, 'GET', '/api/exps', { token });
    assert.equal(sopIds(res).join(','), 'install_chrome', 'a stat failure must not break the readable entries');
});

test('repeated polls keep returning healthy entries instead of failing after a bad file appears', async (t) => {
    const { harness, port, token } = await startHarness(t, {
        seedFiles: { [`${EXPS_DIR}/exp-20261028.md`]: CHROME_DOC() },
        seedDirs: [`${EXPS_DIR}/exp-20260101.md`],
    });

    const first = await request(port, 'GET', '/api/exps', { token });
    assert.equal(sopIds(first).join(','), 'install_chrome');
    harness.advanceTime(5000);
    const second = await request(port, 'GET', '/api/exps', { token });
    assert.equal(sopIds(second).join(','), 'install_chrome', 'the cache must stay healthy across polls');
    assert.deepEqual(second.body.entries, first.body.entries);
});

test('a directory with no readable experience files returns an empty list instead of failing', async (t) => {
    const { port, token } = await startHarness(t, {
        seedDirs: [`${EXPS_DIR}/exp-20260101.md`, `${EXPS_DIR}/exp-20260102.md`],
    });

    const res = await request(port, 'GET', '/api/exps', { token });
    assert.deepEqual(sopIds(res), [], 'no readable entries means an empty list, not a 500');
});

// loadExperienceContext() 注入 /api/chat 的經驗建議；同樣的逐檔容錯缺口不得讓單一壞檔清空所有建議。
test('loadExperienceContext returns matching sections from healthy files', async (t) => {
    const { harness } = await startHarness(t, {
        seedFiles: { [`${EXPS_DIR}/exp-20261028.md`]: CHROME_DOC() },
    });

    const context = harness.loadExperienceContext('chrome', 3);
    assert.match(context, /Installed Google Chrome/, 'healthy file sections should feed the chat context');
});

test('loadExperienceContext skips a directory masquerading as an experience file without dropping healthy advice', async (t) => {
    const { harness } = await startHarness(t, {
        seedFiles: { [`${EXPS_DIR}/exp-20261028.md`]: CHROME_DOC() },
        seedDirs: [`${EXPS_DIR}/exp-20260101.md`],
    });

    const context = harness.loadExperienceContext('chrome', 3);
    assert.match(context, /Installed Google Chrome/, 'a bad file must not blank out the readable file advice');
});

test('loadExperienceContext skips an unreadable experience file and keeps healthy advice', async (t) => {
    const { harness } = await startHarness(t, {
        seedFiles: {
            [`${EXPS_DIR}/exp-20261028.md`]: CHROME_DOC(),
            [`${EXPS_DIR}/exp-20261027.md`]: STEAM_DOC(),
        },
    });
    harness.failReads((file) => (path.basename(file) === 'exp-20261027.md'
        ? Object.assign(new Error('EACCES: permission denied, open'), { code: 'EACCES' })
        : null));

    const context = harness.loadExperienceContext('chrome', 3);
    assert.match(context, /Installed Google Chrome/, 'the unreadable file must not drop the readable file advice');
});

test('loadExperienceContext returns an empty string when no experience file is readable', async (t) => {
    const { harness } = await startHarness(t, {
        seedDirs: [`${EXPS_DIR}/exp-20260101.md`, `${EXPS_DIR}/exp-20260102.md`],
    });

    assert.equal(harness.loadExperienceContext('chrome', 3), '', 'no readable files means empty advice, not a throw');
});
