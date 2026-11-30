'use strict';

// loadAllSOPs 必須隔離單一的壞 SOP 檔：一個不可讀的 SOP.md 不能讓整個目錄載入失敗。
// 只使用暫存目錄，不碰使用者真實 AppData，也不執行任何 PowerShell。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const { loadAllSOPs } = require(path.join(__dirname, '..', 'src', 'sop-parser.js'));

function goodSopContent(id) {
    return [
        '# Visual Agent SOP File v1',
        '',
        '1. Metadata',
        `ID: ${id}`,
        `Name: ${id} SOP`,
        'Category: Test',
        'Risk Level: Low',
        '',
        '2. Execution Steps',
        '',
        '## Check',
        'Commands (PowerShell):',
        '```powershell',
        'Write-Output "true"',
        '```',
        '',
    ].join('\n');
}

// layout: slug -> 'file' | 'sop-file-as-dir'
function tempSopsDir(t, layout) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'va-sops-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    for (const [slug, kind] of Object.entries(layout)) {
        if (kind === 'file') {
            fs.mkdirSync(path.join(dir, slug));
            fs.writeFileSync(path.join(dir, slug, 'SOP.md'), goodSopContent(slug), 'utf8');
        } else if (kind === 'sop-file-as-dir') {
            // A directory named SOP.md passes existsSync but makes readFileSync throw EISDIR.
            fs.mkdirSync(path.join(dir, slug, 'SOP.md'), { recursive: true });
        }
    }
    return dir;
}

test('loads every healthy SOP', (t) => {
    const dir = tempSopsDir(t, { alpha: 'file', beta: 'file' });
    const sops = loadAllSOPs(dir).sort((a, b) => a.id.localeCompare(b.id));
    assert.deepEqual(sops.map((s) => s.id), ['alpha', 'beta']);
    assert.equal(sops[0].name, 'alpha SOP');
});

test('an empty sops directory yields no SOPs', (t) => {
    const dir = tempSopsDir(t, {});
    assert.deepEqual(loadAllSOPs(dir), []);
});

test('skips an unreadable SOP.md but keeps the healthy ones', (t) => {
    const dir = tempSopsDir(t, { good: 'file', bad: 'sop-file-as-dir' });

    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (...args) => warnings.push(args.join(' '));
    let sops;
    try {
        sops = loadAllSOPs(dir);
    } finally {
        console.warn = originalWarn;
    }

    assert.deepEqual(sops.map((s) => s.id), ['good'], 'The healthy SOP must still load');
    assert.equal(warnings.length, 1, 'Exactly one warning for the skipped SOP');
    assert.match(warnings[0], /bad/, 'The warning should name the skipped file');
});

test('still reports a missing sops directory', (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'va-sops-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    assert.throws(
        () => loadAllSOPs(path.join(dir, 'does-not-exist')),
        /SOPs directory not found/
    );
});
