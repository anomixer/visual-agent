'use strict';

const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');

function ipv4Number(ip) {
    const parts = ip.split('.').map(Number);
    return parts.reduce((value, part) => (value * 256) + part, 0);
}

function inIpv4Range(value, base, prefix) {
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return ((value & mask) >>> 0) === ((ipv4Number(base) & mask) >>> 0);
}

function normalizeIpForPolicy(ip = '') {
    const normalized = String(ip || '').trim().toLowerCase();
    if (net.isIP(normalized) !== 6) return normalized;
    const canonical = new URL(`http://[${normalized}]/`).hostname.slice(1, -1);
    const mapped = canonical.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (!mapped) return canonical;
    const high = parseInt(mapped[1], 16);
    const low = parseInt(mapped[2], 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
}

function isDisallowedIp(ip = '') {
    const normalized = normalizeIpForPolicy(ip);
    if (net.isIP(normalized) === 4) {
        const value = ipv4Number(normalized);
        return [
            ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
            ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
            ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
            ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
        ].some(([base, prefix]) => inIpv4Range(value, base, prefix));
    }
    if (net.isIP(normalized) === 6) {
        const firstHextet = parseInt(normalized.split(':', 1)[0] || '0', 16);
        return firstHextet <= 0xff
            || (firstHextet & 0xfe00) === 0xfc00
            || (firstHextet & 0xffc0) === 0xfe80
            || (firstHextet & 0xff00) === 0xff00
            || normalized.startsWith('2001:db8:');
    }
    return true;
}

function parsePublicHttpUrl(input = '') {
    let url;
    try {
        url = new URL(String(input || ''));
    } catch {
        throw new Error('Invalid URL');
    }
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only HTTP(S) URLs are allowed');
    if (url.username || url.password) throw new Error('URLs containing credentials are not allowed');
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(hostname) && isDisallowedIp(hostname)) throw new Error('Private or non-routable network addresses are blocked');
    return url;
}

async function resolvePublicAddress(url, lookup = dns.promises.lookup, signal) {
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(hostname)) return { address: hostname, family: net.isIP(hostname) };
    const addresses = await lookup(hostname, { all: true, verbatim: true, signal });
    if (!Array.isArray(addresses) || addresses.length === 0) throw new Error('DNS lookup returned no addresses');
    if (addresses.some((item) => isDisallowedIp(item.address))) {
        throw new Error('Hostname resolves to a private or non-routable network address');
    }
    return addresses[0];
}

function readResponse(response, maxBytes) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        response.on('data', (chunk) => {
            size += chunk.length;
            if (size > maxBytes) {
                reject(new Error(`Response exceeded the ${maxBytes}-byte limit`));
                response.destroy();
                return;
            }
            chunks.push(chunk);
        });
        response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        response.on('error', reject);
    });
}

async function safeFetchText(input, options = {}) {
    const maxBytes = Number(options.maxBytes) || 1024 * 1024;
    const maxRedirects = Number.isFinite(options.maxRedirects) ? options.maxRedirects : 5;
    const timeoutMs = Number(options.timeoutMs) || 25000;
    const lookup = options.lookup || dns.promises.lookup;
    const deadline = Date.now() + timeoutMs;
    let currentUrl = parsePublicHttpUrl(input);
    const controller = new AbortController();
    let timeoutTimer = null;
    let removeExternalAbort = null;
    const interrupted = new Promise((_, reject) => {
        if (options.signal) {
            const abort = () => {
                controller.abort();
                reject(new Error('Request aborted'));
            };
            if (options.signal.aborted) abort();
            else {
                options.signal.addEventListener('abort', abort, { once: true });
                removeExternalAbort = () => options.signal.removeEventListener('abort', abort);
            }
        }
        timeoutTimer = setTimeout(() => {
            controller.abort();
            reject(new Error('Request timed out'));
        }, timeoutMs);
    });

    const operation = (async () => {
        for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount++) {
            if (controller.signal.aborted) throw new Error('Request aborted');
            const resolved = await resolvePublicAddress(currentUrl, lookup, controller.signal);
            if (controller.signal.aborted) throw new Error('Request aborted');
            const remainingMs = deadline - Date.now();
            if (remainingMs <= 0) throw new Error('Request timed out');
            const transport = currentUrl.protocol === 'https:' ? https : http;
            const result = await new Promise((resolve, reject) => {
                const request = transport.request(currentUrl, {
                    method: 'GET',
                    headers: {
                        'User-Agent': 'visual-agent/safe-fetch',
                        'Accept-Encoding': 'identity',
                        ...(options.headers || {}),
                    },
                    servername: currentUrl.hostname,
                    lookup: (hostname, lookupOptions, callback) => {
                        if (lookupOptions?.all) callback(null, [{ address: resolved.address, family: resolved.family }]);
                        else callback(null, resolved.address, resolved.family);
                    },
                }, async (response) => {
                    try {
                        const status = Number(response.statusCode) || 0;
                        const location = response.headers.location;
                        if ([301, 302, 303, 307, 308].includes(status) && location) {
                            response.resume();
                            resolve({ redirect: new URL(location, currentUrl).toString() });
                            return;
                        }
                        const contentLength = Number(response.headers['content-length']) || 0;
                        if (contentLength > maxBytes) {
                            response.resume();
                            reject(new Error(`Response exceeded the ${maxBytes}-byte limit`));
                            return;
                        }
                        const text = await readResponse(response, maxBytes);
                        resolve({
                            ok: status >= 200 && status < 300,
                            status,
                            url: currentUrl.toString(),
                            headers: response.headers,
                            text,
                        });
                    } catch (error) {
                        reject(error);
                    }
                });
                const timer = setTimeout(() => request.destroy(new Error('Request timed out')), remainingMs);
                request.on('error', (error) => {
                    clearTimeout(timer);
                    reject(error);
                });
                request.on('close', () => clearTimeout(timer));
                const abort = () => request.destroy(new Error('Request aborted'));
                if (controller.signal.aborted) abort();
                else controller.signal.addEventListener('abort', abort, { once: true });
                request.on('close', () => controller.signal.removeEventListener('abort', abort));
                request.end();
            });

            if (!result.redirect) return result;
            if (redirectCount === maxRedirects) throw new Error('Too many redirects');
            currentUrl = parsePublicHttpUrl(result.redirect);
        }
        throw new Error('Too many redirects');
    })();

    try {
        return await Promise.race([operation, interrupted]);
    } finally {
        clearTimeout(timeoutTimer);
        removeExternalAbort?.();
    }
}

module.exports = { isDisallowedIp, parsePublicHttpUrl, safeFetchText };
