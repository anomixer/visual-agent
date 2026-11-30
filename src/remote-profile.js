'use strict';

const REMOTE_PROFILE_LIMITS = {
    machineName: 256,
    userName: 256,
    agentName: 256,
    ip: 64,
    locale: 32,
};

function normalizeBoundedRemoteString(value, limit = 256) {
    if (typeof value !== 'string') return '';
    const flattened = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
    // trimEnd after slice so repeated normalization (route + save + load) converges instead of shrinking each pass.
    return flattened.trim().slice(0, limit).trimEnd();
}

function normalizeRemoteTimestamp(value, fallback = '') {
    if (typeof value !== 'string') return fallback;
    const parsed = Date.parse(value);
    if (!Number.isFinite(parsed)) return fallback;
    return value;
}

function normalizeRemoteNumber(value, { fallback = 0, min = -Infinity, max = Infinity } = {}) {
    const numeric = typeof value === 'number'
        ? value
        : (typeof value === 'string' && value.trim() ? Number(value) : NaN);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.min(max, Math.max(min, numeric));
}

function normalizeRemoteProfile(profile, defaults = {}) {
    const source = profile && typeof profile === 'object' ? profile : {};
    const result = {};
    for (const [key, limit] of Object.entries(REMOTE_PROFILE_LIMITS)) {
        const normalized = normalizeBoundedRemoteString(source[key], limit);
        result[key] = normalized || normalizeBoundedRemoteString(defaults[key], limit);
    }
    return result;
}

module.exports = {
    REMOTE_PROFILE_LIMITS,
    normalizeBoundedRemoteString,
    normalizeRemoteTimestamp,
    normalizeRemoteNumber,
    normalizeRemoteProfile,
};