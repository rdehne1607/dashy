import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorize, project, migrate, validate, pageName } from './config.mjs';
import { blank } from './store.mjs';
import { directory } from './directory.mjs';
process.env.ADMIN_GROUP_ID = 'admin';
process.env.USER_GROUP_ID = 'viewer';
process.env.HOMELAB_WIDGETS = '[]';
function fixture() {
  const data = blank();
  const create = (kind, body) => directory(data, 'POST', kind, null, new URLSearchParams(), body);
  const user = create('Users', { userName: 'Person', externalId: 'subject', active: true });
  const viewer = create('Groups', {
    displayName: 'Viewers',
    externalId: 'viewer',
    members: [{ value: user.id }],
  });
  const admin = create('Groups', { displayName: 'Admins', externalId: 'admin', members: [] });
  return { data, user, viewer, admin };
}
test('SCIM membership and deactivation enforce current privileges', () => {
  const { data, user, viewer, admin } = fixture();
  const canEdit = () => authorize(data, 'subject', true);
  assert.equal(authorize(data, 'subject', false).admin, false);
  assert.throws(canEdit, { status: 403 });
  const patch = (kind, id, op, path, value) =>
    directory(data, 'PATCH', kind, id, null, { Operations: [{ op, path, value }] });
  patch('Groups', admin.id, 'add', 'members', [{ value: user.id }]);
  assert(canEdit().admin);
  patch('Groups', admin.id, 'remove', 'members');
  assert.throws(canEdit, { status: 403 });
  patch('Users', user.id, 'replace', 'active', false);
  assert.throws(() => authorize(data, 'subject', false), { status: 403 });
});
test('migrate preserves group IDs and nested restrictions', () => {
  const { data, viewer, admin } = fixture();
  data.items = [viewer, admin].map((g, i) => ({
    id: 'site-' + i,
    title: g.displayName,
    value: 'https://example.org',
    groups: [g.id],
  }));
  const config = migrate(data);
  const restricted = { visibleToGroups: [admin.id] };
  config.pages = [{ name: 'Private', path: 'private.yml', ...restricted }];
  config.pageInfo.navLinks = [{ title: 'Private', path: 'https://example.org', ...restricted }];
  config.sections[0].widgets = [{ type: 'clock', ...restricted }];
  config.sections[0].items[0].subItems = [{ title: 'Private', url: 'https://example.org', ...restricted }];
  validate(config, data);
  const result = project(config, [viewer]);
  assert.equal(result.sections[0].items.length, 1);
  assert.doesNotMatch(JSON.stringify(result), /Private|Admins|clock|visibleToGroups/);
  assert.equal(config.sections[0].items.length, 2);
  config.sections[0].visibleToGroups = [admin.id];
  assert.deepEqual(project(config, [viewer]).sections, []);
});
test('reject remote pages, invalid groups and editor lockouts', () => {
  for (const path of ['../root', 'https://example.org', '/a/b', 'root']) assert.throws(() => pageName(path));
  assert.equal(pageName('/apps.yml'), 'apps.yml');
  const { data } = fixture();
  for (const appConfig of [{ auth: {} }, { preventWriteToDisk: true }, { disableConfiguration: true }])
    assert.throws(() => validate({ sections: [], appConfig }, data));
  assert.throws(() => validate({ sections: [{ name: 'App', visibleToGroups: ['missing'] }] }, data));
});
