'use strict';

// 驗證 build.bat 失敗時只印出符合實際錯誤的建議，而不是固定的通用清單。
// 全程使用 os.tmpdir() 內的合成日誌，不執行 PowerShell、不執行真實 build。

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const helper = require('../scripts/tauri-build-diagnostics.js');

const HELPER_PATH = path.resolve(__dirname, '..', 'scripts', 'tauri-build-diagnostics.js');
const TARGET = 'x86_64-pc-windows-msvc';
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'va-tauri-diag-'));

let passed = 0;

function joined(lines) {
    return lines.join('\n');
}

function writeLog(name, content, encoding) {
    const filePath = path.join(tmpDir, name);
    if (Buffer.isBuffer(content)) {
        fs.writeFileSync(filePath, content);
    } else {
        fs.writeFileSync(filePath, content, encoding || 'utf8');
    }
    return filePath;
}

// 1. WiX 版本範圍：必須指向 tauri.conf.json / 26.8.7，且不得再吐通用四項建議。
{
    const logText = [
        '   Compiling app v0.1.0 (C:\\dev\\visual-agent\\src-tauri)',
        '    Finished release [optimized] target(s) in 12.34s',
        '        Info Patching Cargo.toml',
        '        Info Running WiX',
        '       Error failed to bundle project \'app version major number cannot be greater than 255\'',
        'error: failed to bundle project: `app version major number cannot be greater than 255`',
    ].join('\r\n');
    const out = joined(helper.diagnose(logText, { logPath: 'C:\\temp\\build.log', target: TARGET }));
    assert.match(out, /wix-version-range/);
    assert.match(out, /src-tauri\/tauri\.conf\.json|tauri\.conf\.json/);
    assert.match(out, /26\.8\.7/);
    assert.match(out, /2026\.8\.7/);
    assert.doesNotMatch(out, /VisualStudio/i);
    assert.doesNotMatch(out, /WebView2/i);
    assert.doesNotMatch(out, /icons\/32x32\.png/i);
    passed++;
}

// 2. MSVC linker 缺失。
{
    const logText = 'error: linker `link.exe` not found\nnote: the msvc targets depend on the MSVC linker';
    const out = joined(helper.diagnose(logText, { logPath: 'x.log', target: TARGET }));
    assert.match(out, /msvc-linker/);
    assert.match(out, /Microsoft\.VisualStudio\.2022\.BuildTools/);
    assert.doesNotMatch(out, /WebView2/i);
    passed++;
}

// 3. WebView2 缺失。
{
    const out = joined(helper.diagnose('error: WebView2 runtime is not installed', { logPath: 'x.log', target: TARGET }));
    assert.match(out, /webview2/);
    assert.match(out, /Microsoft\.EdgeWebView2Runtime/);
    passed++;
}

// 4. icon 檔案問題。
{
    const out = joined(helper.diagnose('Error: icon file src-tauri/icons/icon.icns not found', { logPath: 'x.log', target: TARGET }));
    assert.match(out, /icons/);
    assert.match(out, /tauri icon/);
    passed++;
}

// 5. sidecar 缺失：必須點出實際 target triple。
{
    const out = joined(helper.diagnose('error: couldn\'t find binary `server-x86_64-pc-windows-msvc.exe`', { logPath: 'x.log', target: TARGET }));
    assert.match(out, /sidecar/);
    assert.match(out, new RegExp(`server-${TARGET}\\.exe`));
    passed++;
}

// 6. 產物被鎖住。
{
    const out = joined(helper.diagnose('error: failed to remove file `bundle/msi/x.msi`: os error 32 (being used by another process)', { logPath: 'x.log', target: TARGET }));
    assert.match(out, /locked-artifact/);
    passed++;
}

// 7. 未知錯誤：只印有限尾端並要求附上完整日誌。
{
    const lines = [];
    for (let i = 0; i < 80; i++) lines.push(`line ${i} some unrelated output`);
    lines.push('mystery failure: widget trunnion overtorqued');
    const out = joined(helper.diagnose(lines.join('\n'), { logPath: 'C:\\temp\\weird.log', target: TARGET }));
    assert.match(out, /No known error signature matched/);
    assert.match(out, /Attach the full log to an issue/);
    assert.doesNotMatch(out, /line 0 some unrelated output/);
    assert.match(out, /line 79 some unrelated output/);
    passed++;
}

// 8. 空日誌。
{
    const out = joined(helper.diagnose('', { logPath: 'C:\\temp\\empty.log', target: TARGET }));
    assert.match(out, /empty or unreadable/);
    passed++;
}

// 9. UTF-8 BOM 日誌。
{
    const text = 'error: failed to bundle project \'app version major number cannot be greater than 255\'';
    const buf = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, 'utf8')]);
    const out = joined(helper.diagnose(helper.decodeLogBuffer(buf), { logPath: 'x.log', target: TARGET }));
    assert.doesNotMatch(out, /\uFEFF/);
    assert.match(out, /wix-version-range/);
    passed++;
}

// 10. UTF-16LE（PowerShell 5.1 Tee-Object 預設），含與不含 BOM。
{
    const text = 'error: failed to bundle project \'app version major number cannot be greater than 255\'';
    const plain = Buffer.from(text, 'utf16le');
    assert.match(joined(helper.diagnose(helper.decodeLogBuffer(plain), { logPath: 'x', target: TARGET })), /wix-version-range/);
    const withBom = Buffer.concat([Buffer.from([0xff, 0xfe]), plain]);
    assert.match(joined(helper.diagnose(helper.decodeLogBuffer(withBom), { logPath: 'x', target: TARGET })), /wix-version-range/);
    passed++;
}

// 11. 讀取不存在的日誌路徑。
{
    const out = joined(helper.diagnose(helper.readLog(path.join(tmpDir, 'does-not-exist.log')), { logPath: 'nope.log', target: TARGET }));
    assert.match(out, /empty or unreadable/);
    passed++;
}

// 12. CLI 入口：spawn 真實 helper，只吃合成日誌，不執行 build。
{
    const logPath = writeLog('cli-wix.log', '       Error failed to bundle project \'app version major number cannot be greater than 255\'\n');
    const result = spawnSync(process.execPath, [HELPER_PATH, logPath, TARGET], { encoding: 'utf8' });
    assert.equal(result.status, 0);
    assert.match(result.stdout, /wix-version-range/);
    assert.match(result.stdout, /26\.8\.7/);
    passed++;
}

// 13. readLog 讀取真實檔案（含 UTF-16LE）時的回歸。
{
    const utf16Path = writeLog('file-utf16.log', Buffer.from('Error failed to bundle project: app version major number cannot be greater than 255\n', 'utf16le'));
    assert.match(joined(helper.diagnose(helper.readLog(utf16Path), { logPath: utf16Path, target: TARGET })), /wix-version-range/);
    passed++;
}

// 14. 只比對 error 行：非錯誤的 INFO 行提到 WebView2，不得蓋過真正的 cargo 編譯錯誤。
{
    const log = [
        '[INFO] WebView2 runtime present; bundling will reuse it',
        '[INFO] compiling app v0.1.0',
        'error[E0308]: mismatched types',
    ].join('\n');
    const out = joined(helper.diagnose(log, { logPath: 'mixed.log', target: TARGET }));
    assert.match(out, /cargo-compile/);
    assert.doesNotMatch(out, /Diagnosed from the build log: webview2/);
    passed++;
}

fs.rmSync(tmpDir, { recursive: true, force: true });

console.log(`\n[tauri-build-diagnostics.test] ${passed} passed`);
