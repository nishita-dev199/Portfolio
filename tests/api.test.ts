import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import test from 'node:test';

import {
  extractPreviewImageFromReadme,
  extractProjectFromRepo,
  extractSummaryFromReadme,
} from '../api/_lib/github.js';
import type { ApiRequest, ApiResponse } from '../api/_lib/http.js';
import {
  createSessionToken,
  sanitizeTags,
  sanitizeUrl,
  verifyAdminPassword,
  verifyGithubSignature,
  verifySessionToken,
} from '../api/_lib/security.js';
import loginHandler from '../api/auth/login.js';
import sessionHandler from '../api/auth/session.js';
import adminProjectsHandler from '../api/admin/projects.js';
import webhookHandler from '../api/webhooks/github.js';

function createMockReq(options: {
  method: string;
  headers?: Record<string, string>;
  body?: unknown;
  query?: Record<string, string>;
  ip?: string;
}): ApiRequest {
  const req = new EventEmitter() as unknown as ApiRequest;
  req.method = options.method;
  req.headers = options.headers ?? {};
  req.query = options.query ?? {};
  req.body = options.body;
  req.socket = { remoteAddress: options.ip ?? '127.0.0.1' } as ApiRequest['socket'];
  return req;
}

function createMockRes(): {
  res: ApiResponse;
  getStatus: () => number;
  getBody: () => unknown;
  getHeader: (name: string) => string | string[] | undefined;
} {
  const headers: Record<string, string | string[]> = {};
  let bodyText = '';

  const resObj = {
    statusCode: 200,
    setHeader(name: string, value: string | string[]) {
      headers[name.toLowerCase()] = value;
      return resObj;
    },
    getHeader(name: string) {
      return headers[name.toLowerCase()];
    },
    status(code: number) {
      resObj.statusCode = code;
      return resObj;
    },
    json(data: unknown) {
      bodyText = JSON.stringify(data);
      return resObj;
    },
    send(data: unknown) {
      bodyText = typeof data === 'string' ? data : JSON.stringify(data);
      return resObj;
    },
    end(chunk?: string | Buffer) {
      if (chunk) {
        bodyText += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      }
      return resObj;
    },
  };

  const res = resObj as unknown as ApiResponse;

  return {
    res,
    getStatus: () => res.statusCode,
    getBody: () => (bodyText ? JSON.parse(bodyText) : null),
    getHeader: (name: string) => headers[name.toLowerCase()],
  };
}

test('verifyGithubSignature validates HMAC-SHA256 signatures accurately', () => {
  const secret = 'super-secret-webhook-key';
  const payload = Buffer.from(JSON.stringify({ hello: 'world' }), 'utf8');
  const validSig = `sha256=${crypto.createHmac('sha256', secret).update(payload).digest('hex')}`;

  assert.equal(verifyGithubSignature(payload, validSig, secret), true);
  assert.equal(verifyGithubSignature(payload, `${validSig}00`, secret), false);
  assert.equal(verifyGithubSignature(payload, 'sha256=deadbeef', secret), false);
  assert.equal(verifyGithubSignature(payload, undefined, secret), false);
});

test('createSessionToken and verifySessionToken enforce integrity and expiration', () => {
  const secret = 'a-very-long-session-secret-for-tests';
  const token = createSessionToken(secret, 60);

  assert.equal(verifySessionToken(token, secret), true);
  assert.equal(verifySessionToken(`${token}tampered`, secret), false);
  assert.equal(verifySessionToken(token, 'wrong-secret-key-here'), false);

  const expiredToken = createSessionToken(secret, -10);
  assert.equal(verifySessionToken(expiredToken, secret), false);
});

test('verifyAdminPassword supports scrypt hash and plain password safely', () => {
  const prevPlain = process.env.ADMIN_PASSWORD;
  const prevHash = process.env.ADMIN_PASSWORD_HASH;

  try {
    delete process.env.ADMIN_PASSWORD_HASH;
    process.env.ADMIN_PASSWORD = 'correct-horse-battery';
    assert.equal(verifyAdminPassword('correct-horse-battery'), true);
    assert.equal(verifyAdminPassword('wrong-password'), false);

    delete process.env.ADMIN_PASSWORD;
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync('hashed-pass-123', Buffer.from(salt, 'hex'), 64).toString('hex');
    process.env.ADMIN_PASSWORD_HASH = `scrypt:${salt}:${derived}`;

    assert.equal(verifyAdminPassword('hashed-pass-123'), true);
    assert.equal(verifyAdminPassword('wrong'), false);
  } finally {
    if (prevPlain === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevPlain;
    if (prevHash === undefined) delete process.env.ADMIN_PASSWORD_HASH;
    else process.env.ADMIN_PASSWORD_HASH = prevHash;
  }
});

test('sanitizeUrl blocks XSS schemes and allows safe URLs', () => {
  assert.equal(sanitizeUrl('javascript:alert(1)'), '#');
  assert.equal(sanitizeUrl('data:text/html,<script>alert(1)</script>'), '#');
  assert.equal(sanitizeUrl('https://github.com/nishita-dev199/Portfolio'), 'https://github.com/nishita-dev199/Portfolio');
  assert.equal(sanitizeUrl('/images/cover.png'), '/images/cover.png');
  assert.equal(sanitizeUrl('//evil.com/phish'), '#');
});

test('sanitizeTags deduplicates and trims tags', () => {
  assert.deepEqual(sanitizeTags([' React ', 'react', 'Node.js', '', 123]), ['React', 'Node.js']);
});

test('GitHub extractor skips badges, resolves relative README images, and extracts summary', () => {
  const readme = [
    '# Awesome App',
    '![Build](https://img.shields.io/badge/build-passing-brightgreen)',
    '![Preview](./docs/preview.png)',
    'A full-stack collaborative workspace built for fast real-time team workflows with low-latency syncing.',
    '## Installation',
    'npm install',
  ].join('\n');

  const image = extractPreviewImageFromReadme(readme, 'nishita-dev199/awesome-app', 'main');
  assert.equal(
    image,
    'https://raw.githubusercontent.com/nishita-dev199/awesome-app/main/docs/preview.png'
  );

  const summary = extractSummaryFromReadme(readme);
  assert.match(summary ?? '', /full-stack collaborative workspace/);

  const draft = extractProjectFromRepo(
    {
      id: 42,
      name: 'awesome-app',
      full_name: 'nishita-dev199/awesome-app',
      private: false,
      html_url: 'https://github.com/nishita-dev199/awesome-app',
      description: 'Short desc',
      homepage: 'https://awesome.example.com',
      language: 'TypeScript',
      topics: ['react', 'vite'],
      default_branch: 'main',
    },
    { TypeScript: 5000, CSS: 1000 },
    readme
  );

  assert.equal(draft.title, 'Awesome App');
  assert.equal(draft.image, image);
  assert.equal(draft.demo, 'https://awesome.example.com/');
  assert.ok(draft.tags.includes('TypeScript'));
  assert.ok(draft.tags.includes('React'));
});

test('auth login issues HttpOnly session cookie and protects /api/admin/projects', async () => {
  const prevPass = process.env.ADMIN_PASSWORD;
  const prevSecret = process.env.SESSION_SECRET;

  process.env.ADMIN_PASSWORD = 'admin-secret-password';
  process.env.SESSION_SECRET = 'test-session-secret-more-than-16-chars';

  try {
    // Unauthenticated admin request returns 401
    const unauthReq = createMockReq({ method: 'GET' });
    const unauthMock = createMockRes();
    await adminProjectsHandler(unauthReq, unauthMock.res);
    assert.equal(unauthMock.getStatus(), 401);

    // Wrong password returns 401
    const badLoginReq = createMockReq({
      method: 'POST',
      body: { password: 'wrong' },
      ip: '10.0.0.5',
    });
    const badLoginMock = createMockRes();
    await loginHandler(badLoginReq, badLoginMock.res);
    assert.equal(badLoginMock.getStatus(), 401);

    // Valid login sets HttpOnly cookie and passes session check
    const goodLoginReq = createMockReq({
      method: 'POST',
      body: { password: 'admin-secret-password' },
      ip: '10.0.0.6',
    });
    const goodLoginMock = createMockRes();
    await loginHandler(goodLoginReq, goodLoginMock.res);
    assert.equal(goodLoginMock.getStatus(), 200);
    assert.deepEqual(goodLoginMock.getBody(), { authenticated: true });

    const setCookieHeader = goodLoginMock.getHeader('set-cookie');
    assert.equal(typeof setCookieHeader, 'string');
    assert.match(setCookieHeader as string, /HttpOnly/);
    assert.match(setCookieHeader as string, /SameSite=Strict/);

    const cookiePair = (setCookieHeader as string).split(';')[0];
    const sessionReq = createMockReq({
      method: 'GET',
      headers: { cookie: cookiePair },
    });
    const sessionMock = createMockRes();
    await sessionHandler(sessionReq, sessionMock.res);
    assert.equal(sessionMock.getStatus(), 200);
    assert.deepEqual(sessionMock.getBody(), { authenticated: true });
  } finally {
    if (prevPass === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = prevPass;
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
  }
});

test('GitHub webhook handler rejects invalid signature and ignores private repos', async () => {
  const prevSecret = process.env.GITHUB_WEBHOOK_SECRET;
  process.env.GITHUB_WEBHOOK_SECRET = 'webhook-secret-123';

  try {
    // Bad signature -> 401
    const badReq = createMockReq({
      method: 'POST',
      headers: {
        'x-hub-signature-256': 'sha256=invalid',
        'x-github-event': 'push',
      },
      body: JSON.stringify({ repository: { id: 1, full_name: 'a/b', private: false } }),
    });
    const badRes = createMockRes();
    await webhookHandler(badReq, badRes.res);
    assert.equal(badRes.getStatus(), 401);

    // Valid ping -> 200 pong
    const pingBody = JSON.stringify({ zen: 'Keep it logically awesome.' });
    const pingSig = `sha256=${crypto
      .createHmac('sha256', 'webhook-secret-123')
      .update(pingBody)
      .digest('hex')}`;
    const pingReq = createMockReq({
      method: 'POST',
      headers: {
        'x-hub-signature-256': pingSig,
        'x-github-event': 'ping',
      },
      body: pingBody,
    });
    const pingRes = createMockRes();
    await webhookHandler(pingReq, pingRes.res);
    assert.equal(pingRes.getStatus(), 200);
    assert.deepEqual(pingRes.getBody(), { ok: true, pong: true });

    // Valid private repo push -> ignored safely
    const privBody = JSON.stringify({
      repository: {
        id: 99,
        name: 'secret-repo',
        full_name: 'nishita-dev199/secret-repo',
        private: true,
        html_url: 'https://github.com/nishita-dev199/secret-repo',
      },
    });
    const privSig = `sha256=${crypto
      .createHmac('sha256', 'webhook-secret-123')
      .update(privBody)
      .digest('hex')}`;
    const privReq = createMockReq({
      method: 'POST',
      headers: {
        'x-hub-signature-256': privSig,
        'x-github-event': 'push',
      },
      body: privBody,
    });
    const privRes = createMockRes();
    await webhookHandler(privReq, privRes.res);
    assert.equal(privRes.getStatus(), 200);
    assert.deepEqual(privRes.getBody(), {
      ignored: true,
      reason: 'Private, forked, or archived repository skipped',
    });
  } finally {
    if (prevSecret === undefined) delete process.env.GITHUB_WEBHOOK_SECRET;
    else process.env.GITHUB_WEBHOOK_SECRET = prevSecret;
  }
});
