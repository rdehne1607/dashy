import { readFileSync } from 'node:fs';
import express from 'express';
import { randomBytes, createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { read, db, requireThat as check, Failure } from './store.mjs';
import { authorize, page, audience } from './config.mjs';
import { active, end, lifetime, renew } from './session.mjs';

const env = process.env;
const editor = env.HOMELAB_EDITOR === 'true';
const origin = env.NEXTAUTH_URL;
const client = env.HOMEPAGE_OIDC_CLIENT_ID;
const issuer = env.HOMEPAGE_OIDC_ISSUER;
const secret = env.HOMEPAGE_OIDC_CLIENT_SECRET;
const redirect = origin + '/api/auth/callback/homepage-oidc';
const base = issuer + '/protocol/openid-connect/';
if (
  !client ||
  !secret ||
  !env.ADMIN_GROUP_ID ||
  !env.USER_GROUP_ID ||
  new URL(origin).protocol !== 'https:' ||
  new URL(issuer).protocol !== 'https:' ||
  new URL(origin).origin !== origin
)
  throw Error('Missing dashboard settings');
const jwks = createRemoteJWKSet(new URL(base + 'certs'));
const random = () => randomBytes(32).toString('base64url');
const cookie = (req, key) =>
  req.headers.cookie
    ?.split(/;\s*/)
    .find((v) => v.startsWith(key + '='))
    ?.slice(key.length + 1);
const sid = '__Host-dashy';
const opt = { secure: true, sameSite: 'lax', httpOnly: true, path: '/' };
const hash = (v) => createHash('sha256').update(v).digest('base64url');
const sessionKey = (id) => 'dashy:session:' + client + ':' + hash(id);
const keyFor = (req) => sessionKey(cookie(req, sid) || '');
const shell = readFileSync('dist/index.html', 'utf8');
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.locals.styleNonce = random();
  res.set({
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': [
      "default-src 'self'", "base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'",
      "frame-src 'self'", "script-src 'self'", `style-src 'self' 'nonce-${res.locals.styleNonce}'`, "worker-src 'self' blob:",
      "font-src 'self' data:", "img-src 'self' data: blob:",
      "form-action 'self' " + new URL(issuer).origin,
      "connect-src 'self' " + origin.replace(/^https:/, 'wss:'),
    ].join('; '),
  });
  next();
});
app.get(['/api/healthcheck', '/healthz'], async (_, res) => {
  await db().ping();
  res.json({ ready: true });
});
app.use((req, res, next) => {
  check(req.headers.host === new URL(origin).host, 400);
  if (req.method !== 'GET' && req.method !== 'HEAD') check(req.headers.origin === origin, 403);
  next();
});
async function start(res, { forceLogin = false } = {}) {
  const state = random(),
    nonce = random(),
    verifier = random(),
    bind = random();
  await db().set(
    'dashy:attempt:' + client + ':' + state,
    JSON.stringify({ nonce, verifier, bind }),
    'EX',
    600
  );
  res.cookie('__Host-dashy-' + state, bind, { ...opt, maxAge: 600000 });
  const params = new URLSearchParams({
    client_id: client,
    response_type: 'code',
    redirect_uri: redirect,
    scope: 'openid profile',
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: hash(verifier),
  });
  if (forceLogin) params.set('prompt', 'login');
  res.redirect(303, base + 'auth?' + params);
}
app.get('/api/auth/callback/homepage-oidc', async (req, res) => {
  const { state, code } = req.query;
  check(typeof state === 'string' && /^[\w-]{43}$/.test(state) && typeof code === 'string' && code, 400);
  const name = '__Host-dashy-' + state;
  const key = 'dashy:attempt:' + client + ':' + state;
  const attempt = JSON.parse(await db().get(key));
  check(
    attempt && attempt.bind === cookie(req, name) && (await db().del(key)),
    400,
    'Expired sign-in. Reopen Dashy.'
  );
  res.clearCookie(name, opt);
  const r = await fetch(base + 'token', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: client,
      client_secret: secret,
      code,
      redirect_uri: redirect,
      code_verifier: attempt.verifier,
    }),
  });
  check(r.ok, 401, 'Sign-in failed');
  const tokens = await r.json();
  const { payload } = await jwtVerify(tokens.id_token, jwks, {
    issuer,
    audience: client,
    algorithms: ['RS256'],
    requiredClaims: ['sub', 'exp', 'iat'],
  });
  check(payload.azp === client && payload.nonce === attempt.nonce && tokens.refresh_token, 401);
  authorize(await read(), payload.sub, editor);
  const id = random();
  const ttl = lifetime(tokens);
  const session = { client, sub: payload.sub, grant: tokens.refresh_token, renewed: Date.now() };
  await db().set(sessionKey(id), JSON.stringify(session), 'EX', ttl);
  res.cookie(sid, id, { ...opt, maxAge: ttl * 1000 });
  res.redirect(303, '/');
});
app.post('/api/logout', async (req, res) => {
  const session = JSON.parse(await db().getdel(keyFor(req)));
  res.clearCookie(sid, opt);
  res.set('Clear-Site-Data', '"cache", "storage"');
  if (session) {
    try {
      await end(session);
    } catch {
      return res.status(502).type('html').send(
        '<!DOCTYPE html><title>Dashy</title><p>Signed out of Dashy. Keycloak sign-out could not be confirmed. Sign out at Keycloak too.</p>'
      );
    }
  }
  // Start a fresh PKCE flow so a lingering SSO cookie cannot silently log the user back in.
  return start(res, { forceLogin: true });
});
// Only compiled, non-personal assets are public. Config, user-data and proxies
// are never served from disk, including when a user guesses a subpage key.
app.use((req, res, next) => {
  if (
    !/^\/(?:assets|fonts|web-icons|widget-resources|item-icons)\/|^\/(?:favicon\.ico|loader-delay\.js|loading-screen\.css|theme-fonts\.css|manifest\.json)$/.test(
      req.path
    ) ||
    /%|\\|\.\.|\.ya?ml$/i.test(req.path)
  )
    return next();
  return assets(req, res, next);
});
const assets = express.static('dist', { index: false, redirect: false, fallthrough: false });
app.use(async (req, res, next) => {
  const session = JSON.parse(await db().get(keyFor(req)));
  if (!session || !(await active(session))) {
    res.clearCookie(sid, opt);
    if (
      req.method === 'GET' &&
      req.accepts('html') &&
      !req.path.startsWith('/api/') &&
      !req.path.includes('.')
    )
      return start(res);
    return res.status(401).json({ error: 'Sign in to Dashy' });
  }
  req.subject = session.sub;
  req.dashboardSession = session;
  next();
});
app.get('/api/config', async (req, res) => res.json(await page(req.subject, editor, req.query.page)));
app.post('/config-manager/save', express.json({ limit: '1mb' }), async (req, res) => {
  check(editor && req.is('application/json') && req.body, 403);
  res.json(await page(req.subject, editor, req.body.filename, req.body));
});
app.post('/api/activity', async (req, res) => {
  const session = req.dashboardSession;
  authorize(await read(), session.sub, editor);
  if (Date.now() - (session.renewed || 0) < 60000) return res.sendStatus(204);
  const renewed = await renew(session);
  if (!renewed) return res.sendStatus(401);
  // A concurrent logout must win. Another tab may already have renewed this grant.
  const changed = await db().eval(
    "if redis.call('get',KEYS[1]) ~= ARGV[1] then return 0 end; " +
    "redis.call('set',KEYS[1],ARGV[2],'EX',ARGV[3]); return 1",
    1, keyFor(req), JSON.stringify(session), JSON.stringify(renewed.updated), renewed.ttl
  );
  if (changed) res.cookie(sid, cookie(req, sid), { ...opt, maxAge: renewed.ttl * 1000 });
  res.sendStatus(204);
});
app.get('/api/session', async (req, res) => {
  const role = authorize(await read(), req.subject, editor);
  res.json({ audience: audience(role) });
});
app.get('/schema.json', async (req, res) => {
  authorize(await read(), req.subject, editor);
  res.sendFile('src/utils/config/ConfigSchema.json', { root: process.cwd() });
});
app.get('/{*path}', async (req, res) => {
  authorize(await read(), req.subject, editor);
  if (req.path.includes('.') || /^\/(?:api|scim|cors-proxy|config-manager|user-data)(\/|$)/.test(req.path))
    return res.sendStatus(404);
  // Firefox suppresses the Origin on a form POST under no-referrer.
  // Keep the strict Origin check and limit referrers to this host.
  res.set('Referrer-Policy', 'same-origin');
  res.type('html').send(shell.replace('<head>', `<head><meta name="dashy-style" nonce="${res.locals.styleNonce}">`));
});
app.use((e, req, res, _next) => {
  const status = e instanceof Failure ? e.status : [400, 404, 413].includes(e.status) ? e.status : 503;
  if (status === 503) console.warn('Dashy request failed', e.name);
  res
    .status(status)
    .json({ success: false, message: e instanceof Failure ? e.message : 'Dashboard unavailable' });
});
app.listen(Number(env.PORT || 3000), env.BIND_HOST || '0.0.0.0');
