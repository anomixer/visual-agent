'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');

const root = path.join(__dirname, '..');
const packageJson = require(path.join(root, 'package.json'));
const tauriConfig = require(path.join(root, 'src-tauri', 'tauri.conf.json'));

let passed = 0;
// WiX 只接受 major ≤ 255，bundle 版本取曆法年份後兩碼（2026.8.7 → 26.8.7）；
// App 顯示版本仍由 package.json 經 /api/meta 提供。
const [calendarYear, minor, patch] = packageJson.version.split('.');
const bundleMajor = Number(calendarYear.slice(-2));
assert.ok(bundleMajor <= 255, `WiX major 必須 ≤ 255，實際為 ${bundleMajor}`);
assert.equal(tauriConfig.version, `${calendarYear.slice(-2)}.${minor}.${patch}`);
passed++;

const csp = tauriConfig.app?.security?.csp || '';
assert.equal(typeof csp, 'string');
assert.ok(csp.includes("default-src 'self'"));
assert.ok(csp.includes("script-src 'self' 'unsafe-inline'"));
assert.ok(csp.includes("object-src 'none'"));
assert.ok(csp.includes("base-uri 'none'"));
assert.ok(csp.includes("frame-src 'none'"));
assert.ok(csp.includes('ipc: http://ipc.localhost'));
assert.ok(csp.includes('http://localhost:3210'));
passed++;

for (const asset of ['sops/**/*', 'skills/**/*', 'plugins/**/*', 'public/**/*']) {
    assert.ok(packageJson.pkg?.assets?.includes(asset), `Missing pkg asset: ${asset}`);
}
passed++;

console.log(`\n[release-config.test] ${passed} passed`);
