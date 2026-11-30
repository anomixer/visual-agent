'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempAppData = fs.mkdtempSync(path.join(os.tmpdir(), 'visual-agent-anthropic-history-'));
process.env.APPDATA = tempAppData;
const llm = require(path.join(__dirname, '..', 'src', 'llm.js'));
const originalFetch = global.fetch;
const trapped = () => ({ toString: 1, valueOf: 2 });

(async () => {
    try {
        const requests = [];
        global.fetch = async (url, options) => {
            requests.push({ url: String(url), body: JSON.parse(options.body) });
            return new Response(JSON.stringify({ content: [{ type: 'text', text: 'anthropic-ok' }] }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
            });
        };
        const reply = await llm.chatWithLLM('hello', [{ role: 'user', content: trapped() }], {
            providerOverride: 'Anthropic Claude',
            baseUrlOverride: 'https://api.anthropic.com/v1',
        });
        assert.equal(reply, 'anthropic-ok');
        assert.equal(requests.length, 1);
        assert.match(requests[0].url, /\/messages$/);
        assert.deepEqual(requests[0].body.messages[0], {
            role: 'user',
            content: '{"toString":1,"valueOf":2}',
        });
        assert.equal(requests[0].body.messages.at(-1).role, 'user');
        assert.equal(typeof requests[0].body.messages.at(-1).content, 'string');

        console.log('\n[llm-anthropic-history.test] 1 passed');
    } finally {
        global.fetch = originalFetch;
        fs.rmSync(tempAppData, { recursive: true, force: true });
    }
})().catch((error) => {
    console.error(error);
    process.exit(1);
});