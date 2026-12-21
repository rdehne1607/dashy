import test from 'node:test';
import assert from 'node:assert/strict';
import { lifetime, renew } from './session.mjs';

test('sliding idle window respects remaining provider lifetime', () => {
  assert.equal(lifetime({refresh_expires_in: 86400}), 14400);
  assert.equal(lifetime({refresh_expires_in: 7}), 7);
  for (const value of [undefined, 0, -1, 'bad']) assert.throws(() => lifetime({refresh_expires_in: value}));
});

test('refresh verifies client and subject before accepting the rotated grant', async (t) => {
  process.env.HOMEPAGE_OIDC_ISSUER = 'https://id.example.org';
  process.env.HOMEPAGE_OIDC_CLIENT_SECRET = 'fixture';
  process.env.HOMEPAGE_OIDC_CLIENT_ID = 'homepage';
  const session = {client: 'homepage', sub: 'test', grant: 'before'};
  let subject = 'test';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/token')) {
      assert.equal(options.body.get('refresh_token'), 'before');
      return Response.json({ refresh_token: 'after', refresh_expires_in: 14400 });
    }
    assert.ok(url.endsWith('/introspect'));
    assert.equal(options.body.get('token'), 'after');
    return Response.json({ active: true, client_id: 'homepage', sub: subject });
  });
  assert.equal((await renew(session)).updated.grant, 'after');
  subject = 'other';
  assert.equal(await renew(session), null);
});
