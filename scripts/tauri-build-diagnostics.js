'use strict';
// 從 build.bat 擷取的 Tauri 建置日誌中辨識已知失敗原因，只印出符合的建議。
// 用法：node scripts\tauri-build-diagnostics.js <log 路徑> [rust target]
const fs = require('node:fs');

const TAIL_LINES = 30;

function decodeLogBuffer(buf) {
    if (!buf || buf.length === 0) return '';
    // PowerShell 5.1 的 Tee-Object 只會寫 UTF-16LE（無 -Encoding 參數），可能帶 BOM。
    if (buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString('utf16le');
    if (buf[0] === 0xfe && buf[1] === 0xff) {
        const swapped = Buffer.from(buf.slice(2));
        swapped.swap16();
        return swapped.toString('utf16le');
    }
    if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.slice(3).toString('utf8');
    const sample = buf.slice(0, 512);
    let oddZeros = 0;
    for (let i = 1; i < sample.length; i += 2) if (sample[i] === 0x00) oddZeros++;
    if (sample.length >= 4 && oddZeros > sample.length / 4) return buf.toString('utf16le');
    return buf.toString('utf8');
}

function readLog(logPath) {
    try {
        return decodeLogBuffer(fs.readFileSync(logPath));
    } catch {
        return '';
    }
}

const ERROR_RE = /\b(?:error|failed|failure|denied|cannot|can't|could not|couldn't|not found|missing|panic|fatal)\b/i;

function errorLines(text) {
    return text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && ERROR_RE.test(line));
}

function tailLines(text, limit = TAIL_LINES) {
    const lines = text.split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line.trim());
    return lines.slice(-limit);
}

const SIGNATURES = [
    {
        id: 'wix-version-range',
        match: (errors) => errors.some((line) => /major number cannot be greater than 255/i.test(line)),
        advice: () => [
            '  Cause: WiX/MSI rejects a bundle version whose major number exceeds 255.',
            '  Fix:   edit src-tauri/tauri.conf.json and set "version" to the two-digit',
            '         calendar-year tail, e.g. 2026.8.7 -> "26.8.7", 2027.x.y -> "27.x.y".',
            '         Keep package.json at 2026.8.7 (in-app version comes from /api/meta);',
            '         leave src-tauri/Cargo.toml as is.',
            '  Note:  test/release-config.test.js enforces major <= 255, and both the',
            '         MSI and NSIS installers use this bundle version.',
        ],
    },
    {
        id: 'msvc-linker',
        match: (errors) => errors.some((line) => /(LINK\s*:\s*fatal error|link\.exe|error: linker|linker .*(?:not found|cannot)|Visual Studio Build Tools|MSVC.*(?:not found|missing)|vswhere)/i.test(line)),
        advice: () => [
            '  Cause: the MSVC linker / C++ build tools are missing or not on PATH.',
            '  Fix:   winget install Microsoft.VisualStudio.2022.BuildTools',
            '         Include the workload: Desktop development with C++.',
            '         Open a new terminal afterwards so PATH is refreshed.',
        ],
    },
    {
        id: 'webview2',
        match: (errors) => errors.some((line) => /webview2/i.test(line)),
        advice: () => [
            '  Cause: the WebView2 runtime is missing.',
            '  Fix:   winget install Microsoft.EdgeWebView2Runtime',
        ],
    },
    {
        id: 'icons',
        match: (errors) => errors.some((line) => /(icon.{0,40}(?:not found|missing|invalid|failed|cannot|unable|error)|(?:not found|missing|invalid|failed|cannot|unable).{0,40}icon|\.icns\b)/i.test(line)),
        advice: () => [
            '  Cause: a required icon file is missing or invalid.',
            '  Fix:   check src-tauri\\icons\\ needs .ico, .png and .icns files, or run',
            '         npm exec -- tauri icon public\\icons\\icon.png',
        ],
    },
    {
        id: 'sidecar',
        match: (errors, ctx) => errors.some((line) => /(external ?bin|external binary|sidecar|couldn't find binary)/i.test(line)) ||
            errors.some((line) => line.includes(`server-${ctx.target}`)),
        advice: (ctx) => [
            '  Cause: the Node sidecar binary is missing or misnamed.',
            `  Expect: src-tauri\\binaries\\server-${ctx.target}.exe`,
            '  Fix:   re-run the pkg sidecar step (STEP 3), and make sure the name',
            '         matches bundle.externalBin in src-tauri\\tauri.conf.json.',
        ],
    },
    {
        id: 'locked-artifact',
        match: (errors) => errors.some((line) => /(os error 32|being used by another process|access is denied|permission denied|failed to remove file|failed to rename|EBUSY|EPERM)/i.test(line)),
        advice: () => [
            '  Cause: a previous build output is locked by another process.',
            '  Fix:   close any running Visual Agent instance and antivirus scans, then',
            '         retry. If it persists, clear src-tauri\\target\\release\\bundle manually.',
        ],
    },
    {
        id: 'cargo-compile',
        match: (errors) => errors.some((line) => /(error\[E\d+\]|could not compile)/i.test(line)),
        advice: () => [
            '  Cause: Rust compilation failed.',
            '  Fix:   fix the first error[E....] reported in the log, then rebuild.',
        ],
    },
    {
        id: 'generic-bundle',
        match: (errors) => errors.some((line) => /(failed to bundle project|bundling|WixTools|NSIS)/i.test(line)),
        advice: () => [
            '  Cause: the bundling stage failed.',
            '  Fix:   review the "bundle" section of src-tauri\\tauri.conf.json',
            '         (identifier, icons, targets) and the WiX/NSIS lines in the log.',
        ],
    },
];

function diagnose(logText, options = {}) {
    const logPath = options.logPath || '';
    const target = options.target || 'x86_64-pc-windows-msvc';
    const out = [];

    if (!logText || !logText.trim()) {
        out.push(`[build.bat] Build log is empty or unreadable (${logPath || 'no path'}).`);
        out.push('[build.bat] Re-run build.bat and read the console output above.');
        if (logPath) out.push(`Full build log: ${logPath}`);
        return out;
    }

    const errors = errorLines(logText);
    const ctx = { target, logPath };
    const hit = SIGNATURES.find((sig) => sig.match(errors, ctx));

    if (hit) {
        out.push(`[build.bat] Diagnosed from the build log: ${hit.id}`);
        out.push('');
        out.push(...hit.advice(ctx));
        out.push('');
        out.push('  Matching log line(s):');
        for (const line of errors.slice(0, 5)) out.push(`    ${line}`);
    } else {
        out.push('[build.bat] No known error signature matched.');
        out.push('');
        out.push(`Last ${TAIL_LINES} log lines:`);
        for (const line of tailLines(logText)) out.push(`  ${line}`);
        out.push('');
        out.push(`Attach the full log to an issue: ${logPath}`);
    }

    if (logPath) {
        out.push('');
        out.push(`Full build log: ${logPath}`);
    }
    return out;
}

module.exports = { diagnose, decodeLogBuffer, errorLines, tailLines, readLog, SIGNATURES };

if (require.main === module) {
    const logPath = process.argv[2];
    const target = process.argv[3] || 'x86_64-pc-windows-msvc';
    const lines = diagnose(readLog(logPath), { logPath, target });
    for (const line of lines) console.log(line);
}
