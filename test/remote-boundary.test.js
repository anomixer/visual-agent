'use strict';
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { RemoteAgentService } = require(path.join(__dirname, '..', 'src', 'remote-agent.js'));
const { normalizeBoundedRemoteString, normalizeRemoteProfile } = require(path.join(__dirname, '..', 'src', 'remote-profile.js'));
const { createChatHarness } = require('./helpers/chat-harness.js');

const BAD = { toString: 1, valueOf: 2 };

const REMOTE_I18N = {
    'remote.inviteCountdown': '剩餘 {seconds} 秒',
    'remote.disconnected': '未連線',
    'remote.connected': '已連線',
    'remote.pending': '等待允許',
    'remote.bannedRemaining': '暫時無法連線，{seconds} 秒後解除限制。',
    'remote.connectingTo': 'connecting to {host}.',
    'remote.waitingResponse': 'waiting for response.',
    'remote.requestTitle': '遠端連線請求',
    'remote.requestSummary': '有另一台 Visual Agent 想要與您通訊',
    'remote.connectDetails': '機器名稱：{machineName}\n使用者名稱：{userName}\nAI 名稱：{agentName}\nIP：{ip}\n說明：是否接受對方連線？接受後，你們雙方與 AI 對話就能互通有無。',
    'remote.invitationTimeout': '連線邀請已逾時。',
    'remote.invitationCancelled': '連線邀請已取消。',
    'remote.peerCancelledInvitation': '對方已取消連線邀請。',
};

function createSocket() {
    const socket = new EventEmitter();
    socket.remoteAddress = '192.0.2.10';
    socket.remotePort = 50000;
    socket.destroyed = false;
    socket.ended = false;
    socket.frames = [];
    socket.write = (text) => {
        socket.frames.push(JSON.parse(text));
        return true;
    };
    socket.end = () => { socket.ended = true; };
    socket.destroy = () => { socket.destroyed = true; };
    return socket;
}

function createActiveService(options = {}) {
    const service = new RemoteAgentService(options);
    const socket = createSocket();
    service.handleHello(socket, { sessionId: 'boundary', profile: { machineName: 'peer' } });
    service.respondToSession('boundary', true, { machineName: 'local' });
    return { service, socket };
}

function createOutgoingService() {
    const service = new RemoteAgentService();
    const socket = createSocket();
    service.sessions.set('outgoing', {
        id: 'outgoing', direction: 'outgoing', status: 'pending_approval', socket,
        peer: {}, local: { machineName: 'local' }, messages: [], messageBytes: 0,
    });
    service.socketToSessionId.set(socket, 'outgoing');
    return { service, socket };
}

function allStrings(value, prefix = '', found = []) {
    if (typeof value === 'string') found.push([prefix, value.length]);
    else if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) allStrings(child, `${prefix}.${key}`, found);
    }
    return found;
}

function createPromptSession() {
    return {
        local: { agentName: BAD, machineName: BAD },
        peer: { agentName: BAD, userName: BAD, machineName: BAD, ip: BAD },
        messages: [{
            type: 'chalkboard_state',
            imageDataUrl: 'data:image/png;base64,AA==',
            senderLabel: BAD,
            caption: BAD,
            createdAt: BAD,
        }],
    };
}

function createBadSeedHarness(options = {}) {
    return createChatHarness({
        ...options,
        seedFiles: {
            'appdata/visual-agent/remote-profile.json': JSON.stringify({
                machineName: BAD,
                userName: BAD,
                agentName: BAD,
                ip: BAD,
                locale: 'en-US',
            }),
        },
    });
}

test('bounded remote strings converge and profiles drop unknown keys', () => {
    const once = normalizeBoundedRemoteString('a '.repeat(20), 4);
    assert.equal(once, 'a a');
    assert.equal(normalizeBoundedRemoteString(once, 4), once);
    const profile = normalizeRemoteProfile(
        { machineName: 'peer-pc', extraSecret: 'keep-me', userName: BAD },
        { userName: 'fallback', locale: 'zh-TW' }
    );
    assert.equal(profile.machineName, 'peer-pc');
    assert.equal(profile.userName, 'fallback');
    assert.equal(profile.locale, 'zh-TW');
    assert.equal(Object.hasOwn(profile, 'extraSecret'), false);
});

test('incoming peer profile fields are normalized and bounded', (t) => {
    const service = new RemoteAgentService();
    const socket = createSocket();
    service.handleHello(socket, {
        sessionId: 'profile',
        machineName: ` ${'m'.repeat(400)}\nname `,
        profile: { userName: BAD, agentName: ' peer-agent ', locale: BAD },
    });
    t.after(() => service.clearPendingTimeout(service.getSession('profile')));
    const peer = service.getSession('profile').peer;
    assert.equal(peer.machineName, 'm'.repeat(256));
    assert.equal(peer.userName, '');
    assert.equal(peer.agentName, 'peer-agent');
    assert.equal(peer.locale, 'zh-TW');
    assert.equal(peer.ip, '192.0.2.10');
    assert.ok(allStrings(peer).every(([, length]) => length <= 256));
});

test('oversized peer profile cannot amplify retained state', (t) => {
    const service = new RemoteAgentService();
    const socket = createSocket();
    service.handleHello(socket, { sessionId: 'large', profile: { agentName: 'x'.repeat(15 * 1024 * 1024) } });
    t.after(() => service.clearPendingTimeout(service.getSession('large')));
    const state = service.getState();
    assert.ok(state.sessions[0].peer.agentName.length <= 256);
    assert.ok(Buffer.byteLength(JSON.stringify(state)) < 16 * 1024);
    assert.ok(service.getSession('large').messageBytes <= 32 * 1024 * 1024);
    assert.ok(!state.pendingApprovals[0].messages);
});

test('malformed hello acknowledgement cannot partially activate a session', () => {
    const { service, socket } = createOutgoingService();
    assert.doesNotThrow(() => service.handlePayload(socket, {
        type: 'hello_ack',
        profile: { machineName: BAD, userName: null, agentName: BAD },
    }));
    const session = service.getSession('outgoing');
    assert.equal(session.status, 'active');
    assert.equal(session.peer.machineName, '');
    assert.equal(session.peer.userName, '');
    assert.equal(session.peer.agentName, '');
    assert.equal(service.getState().sessions[0].messages.at(-1).text.includes('accepted'), true);
});

test('framed handler failures are diagnosed separately from malformed JSON', () => {
    const errors = [];
    const service = new RemoteAgentService({ onError: (error) => errors.push(error.message) });
    service.handlePayload = () => { throw new Error('synthetic handler failure'); };
    const socket = createSocket();
    service.attachSocketHandlers(socket);
    service.handleSocketData(socket, Buffer.from('{"type":"synthetic"}\n'));
    assert.deepEqual(errors, ['Remote payload handler failed: synthetic handler failure']);
    service.handleSocketData(socket, Buffer.from('{broken\n'));
    assert.match(errors.at(-1), /^Remote payload parse failed: /);
});

test('incoming AI status and control messages keep bounded string fields', () => {
    const { service, socket } = createActiveService();
    service.handlePayload(socket, { type: 'ai_status', senderLabel: BAD, createdAt: BAD });
    let status = service.getSession('boundary').aiStatus;
    assert.equal(status.remoteAi, 'idle');
    assert.equal(status.remoteAiLabel, 'peer');
    assert.ok(Number.isFinite(Date.parse(status.updatedAt)));

    service.handlePayload(socket, { type: 'disconnect', reason: BAD });
    const session = service.getSession('boundary');
    status = session.aiStatus;
    assert.equal(session.status, 'disconnected');
    assert.equal(typeof session.disconnectReason, 'string');
    assert.ok(session.messages.at(-1).text.length <= 512);
});

test('pending approvals expose only the summary consumed by the frontend', (t) => {
    const service = new RemoteAgentService();
    const socket = createSocket();
    service.handleHello(socket, {
        sessionId: 'pending',
        profile: { machineName: 'peer-pc', userName: 'alice', agentName: 'peer-ai', locale: 'en-US' },
    });
    t.after(() => service.clearPendingTimeout(service.getSession('pending')));
    const summary = service.getState().pendingApprovals[0];
    assert.deepEqual(Object.keys(summary).sort(), ['agentName', 'host', 'id', 'ip', 'machineName', 'pendingExpiresAt', 'userName'].sort());
    assert.equal(summary.id, 'pending');
    assert.equal(summary.machineName, 'peer-pc');
    assert.equal(summary.pendingExpiresAt, service.getSession('pending').pendingExpiresAt);
});

test('persisted malformed remote profile falls back field by field', (t) => {
    const harness = createBadSeedHarness();
    t.after(() => harness.dispose());
    const profile = harness.getRemoteProfile();
    assert.equal(profile.ip, '127.0.0.1');
    assert.equal(typeof profile.machineName, 'string');
    assert.equal(typeof profile.userName, 'string');
    assert.equal(typeof profile.agentName, 'string');
    assert.equal(profile.locale, 'en-US');
});

test('local agent prompt context tolerates malformed remote identity and messages', (t) => {
    const harness = createBadSeedHarness();
    t.after(() => harness.dispose());
    const context = harness.buildLocalAgentContext(createPromptSession());
    assert.equal(typeof context, 'string');
});

test('hardware status replies tolerate malformed disk volumes', async (t) => {
    const harness = createBadSeedHarness();
    t.after(() => harness.dispose());
    const reply = await harness.buildLocalHardwareStatusReply('en-US', {
        disk: { volumes: [{ name: BAD, free: BAD, size: BAD }] },
    });
    assert.equal(typeof reply, 'string');
    assert.match(reply, /Disk: 0GB free \/ 0GB total/);
});

test('peer AI continuation text uses safe identity fallbacks', (t) => {
    const harness = createBadSeedHarness();
    t.after(() => harness.dispose());
    assert.equal(harness.buildPeerAiContinuationText(createPromptSession(), 'continue'), 'Local AI 給 Remote AI 的協作交接：continue\n\n請你現在接續協作。若 Chalkboard 已有棋盤、格線、座標或共同定義，不要重畫或改定義；請沿用既有定義，使用 clear:false，只更新你的下一步、棋步或協調補充。');
});

test('latest chalkboard context tolerates malformed message fields', (t) => {
    const harness = createBadSeedHarness();
    t.after(() => harness.dispose());
    const context = harness.buildLatestChalkboardContext(createPromptSession(), 'en-US');
    assert.equal(typeof context, 'string');
});

test('incoming and outgoing message numbers reject coercion traps', () => {
    const { service, socket } = createActiveService();
    assert.doesNotThrow(() => service.handlePayload(socket, {
        type: 'chalkboard_state', width: BAD, height: BAD, revision: BAD,
    }));
    const incoming = service.getSession('boundary').messages.at(-1);
    assert.equal(incoming.width, 0);
    assert.equal(incoming.height, 0);
    assert.equal(incoming.revision, 0);
    assert.doesNotThrow(() => service.sendChalkboardState('boundary', { width: BAD, height: BAD }));
    const outgoing = service.getSession('boundary').messages.at(-1);
    assert.equal(outgoing.width, 0);
    assert.equal(outgoing.height, 0);
});

test('terminal session pruning and rejection bookkeeping tolerate malformed values', (t) => {
    const service = new RemoteAgentService();
    t.after(() => service.clearPendingTimeout(service.getSession('rejection')));
    const socket = createSocket();
    service.handleHello(socket, { sessionId: 'rejection', profile: { machineName: 'peer' } });
    assert.doesNotThrow(() => service.recordRejectedInvitation(BAD));
    assert.doesNotThrow(() => service.respondToSession('rejection', false, { machineName: 'local' }));

    const outgoing = createOutgoingService();
    assert.doesNotThrow(() => outgoing.service.handlePayload(outgoing.socket, { type: 'hello_reject', bannedUntil: BAD, reason: BAD }));
    const rejected = outgoing.service.getSession('outgoing');
    assert.equal(rejected.status, 'rejected');
    assert.equal(typeof rejected.bannedUntil, 'string');
    assert.equal(typeof rejected.messages.at(-1).text, 'string');
    assert.ok(rejected.messages.at(-1).text.length <= 512);

    for (let index = 0; index < 33; index += 1) {
        service.sessions.set(`terminal-${index}`, {
            id: `terminal-${index}`, direction: 'incoming', status: 'disconnected',
            lastEventAt: index === 0 ? BAD : new Date(2026, 0, 1, 0, 0, index).toISOString(),
            createdAt: BAD, messages: [], messageBytes: 0,
        });
    }
    assert.doesNotThrow(() => service.pruneTerminalSessions());
    assert.equal(service.sessions.has('terminal-0'), false);
});

test('legacy model share transitions remain valid and malformed fields are bounded', () => {
    const { service, socket } = createActiveService();
    assert.doesNotThrow(() => service.handlePayload(socket, {
        type: 'model_share_request', createdAt: BAD, requestedBy: BAD,
        proxyToken: BAD, expiresAt: BAD, note: BAD,
        provider: { agentName: BAD }, consumer: { machineName: BAD },
    }));
    assert.equal(service.getSession('boundary').modelShare.status, 'pending');
    assert.doesNotThrow(() => service.handlePayload(socket, {
        type: 'model_share_response', accept: true, createdAt: BAD,
        respondedBy: BAD, proxyToken: BAD, expiresAt: BAD,
        provider: { agentName: BAD }, consumer: { machineName: BAD },
    }));
    assert.equal(service.getSession('boundary').modelShare.status, 'active');
    assert.doesNotThrow(() => service.handlePayload(socket, {
        type: 'model_share_cancel', createdAt: BAD, cancelledBy: BAD, reason: BAD,
    }));
    assert.equal(service.getSession('boundary').modelShare.status, 'idle');
    assert.equal(service.getSession('boundary').modelShare.lastStatus, 'active');
});

test('outgoing system text is bounded without truncating chat messages', () => {
    const { service } = createActiveService();
    const long = 'x'.repeat(4096);
    assert.doesNotThrow(() => service.sendSystemMessage('boundary', long));
    assert.equal(service.getSession('boundary').messages.at(-1).text.length, 512);
    const message = service.sendChatMessage('boundary', { text: long, senderType: 'user' });
    assert.equal(message.text, long);
});

function extractFunction(name) {
    const sourcePath = path.join(__dirname, '..', 'public', 'app.js');
    const source = fs.readFileSync(sourcePath, 'utf8');
    const pattern = new RegExp(`^function ${name}\\([^)]*\\) \\{[^]*?^\\}\\r?$`, 'gm');
    const matches = [...source.matchAll(pattern)];
    assert.equal(matches.length, 1, `Expected one actual declaration of ${name}`);
    return matches[0][0];
}

function createFrontendContext() {
    const context = {
        console,
        Date,
        currentLocale: 'zh-TW',
        remoteProfile: { agentName: 'local-ai', machineName: 'local-pc', userName: 'owner' },
        remoteState: { sessions: [], pendingApprovals: [] },
        selectedRemoteSessionId: '',
        localStorage: { setItem() {} },
        t: (key, params = {}) => {
            const template = REMOTE_I18N[key];
            if (typeof template !== 'string') return undefined;
            return template.replace(/\{(\w+)\}/g, (_, name) => params[name] ?? '');
        },
        getActiveRemoteSession: () => context.remoteState.sessions.find((item) => item.id === context.selectedRemoteSessionId) || null,
    };
    vm.createContext(context);
    const declarations = ['getMentionHighlightNames', 'getMentionParticipants', 'normalizeRemoteDisplayString', 'getSecondsRemaining', 'formatRemoteCountdown', 'getRemoteStatusText',
        'buildRemoteHintText', 'buildRemoteRenderSignature', 'getSortedRemoteSessions', 'formatRemoteSender',
        'renderRemotePopup', 'escapeHtml'].map(extractFunction).join('\n');
    vm.runInContext(declarations, context);
    return context;
}

test('frontend mention, countdown and hint helpers tolerate malformed remote data', () => {
    const context = createFrontendContext();
    context.selectedRemoteSessionId = 'malformed';
    context.remoteState.sessions = [{
        id: 'malformed', status: 'active', host: BAD, createdAt: BAD,
        peer: { machineName: BAD, userName: BAD, agentName: BAD, ip: BAD },
        bannedUntil: BAD, pendingExpiresAt: BAD,
        aiStatus: { localAi: 'idle', remoteAi: 'idle', updatedAt: BAD },
        messages: [],
    }];
    assert.deepEqual(JSON.parse(JSON.stringify(context.getMentionParticipants())), [
        { name: 'local-ai', role: 'Local AI' },
    ]);
    assert.equal(context.getSecondsRemaining(BAD), 0);
    assert.equal(context.formatRemoteCountdown(BAD), '');
    assert.doesNotThrow(() => context.buildRemoteHintText(context.getActiveRemoteSession()));
    assert.equal(typeof context.buildRemoteHintText(context.getActiveRemoteSession()), 'string');
    const active = context.getActiveRemoteSession();
    const pending = { ...active, status: 'pending_approval' };
    assert.doesNotThrow(() => context.getRemoteStatusText(pending));
    assert.equal(typeof context.getRemoteStatusText(pending), 'string');
    context.remoteState.sessions.push({ id: 'valid', status: 'active', createdAt: '2026-11-29T00:00:00.000Z' });
    assert.deepEqual(
        JSON.parse(JSON.stringify(context.getSortedRemoteSessions().map((session) => session.id))),
        ['valid', 'malformed']
    );
    assert.equal(context.formatRemoteSender({ senderLabel: BAD }), '使用者');
    assert.equal(context.escapeHtml(BAD), '');
    assert.equal(typeof context.buildRemoteRenderSignature(active), 'string');
});

test('frontend invitation popup consumes the compact pending summary', () => {
    const context = createFrontendContext();
    context.remoteRequestTitle = { textContent: '' };
    context.remoteRequestSummary = { textContent: '' };
    context.remoteRequestDetails = { textContent: '' };
    context.remoteRequestTimeout = { textContent: '' };
    context.remoteRequestOverlay = { classList: { add() {}, remove() {} } };
    context.remoteState.pendingApprovals = [{
        id: 'pending', host: '192.0.2.10', machineName: 'peer-pc', userName: 'alice',
        agentName: 'peer-ai', ip: '192.0.2.10', pendingExpiresAt: 'not-a-date',
    }];
    assert.doesNotThrow(() => context.renderRemotePopup());
    assert.equal(context.pendingRemoteRequestId, 'pending');
    assert.match(context.remoteRequestDetails.textContent, /peer-pc/);
    assert.match(context.remoteRequestDetails.textContent, /alice/);
    assert.match(context.remoteRequestDetails.textContent, /peer-ai/);
    assert.match(context.remoteRequestDetails.textContent, /192\.0\.2\.10/);
});