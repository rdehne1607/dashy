import { createHash } from 'node:crypto';
import Ajv from 'ajv';
import formats from 'ajv-formats';
import schema from '../src/utils/config/ConfigSchema.json' with {type: 'json'};
import { db, access, requireThat as check, Failure } from './store.mjs';
import { catalog, populate } from './widgets.mjs';

const ajv = new Ajv({ strict: false, allErrors: false });
formats(ajv);
const valid = ajv.compile(schema);
const directoryKey = 'homepage:v1'; // Retain the existing SCIM directory and rollback data.
const pageKey = (name) => 'dashy:v1:page:' + name;
const root = 'root';
export function pageName(path) {
  if (!path) return root;
  const name = String(path).replace(/^\.?\//, '');
  check(/^[a-zA-Z0-9_-]{1,64}(?:\.ya?ml|\.json)?$/.test(name) && name !== root, 400, 'Use a local page key');
  return name;
}
export function authorize(data, sub, editor) {
  const role = access(data, sub);
  check(
    role.admin ||
      (!editor &&
        role.groups.some((g) => !!process.env.USER_GROUP_ID && g.externalId === process.env.USER_GROUP_ID)),
    403,
    'Dashboard membership required'
  );
  return role;
}
export function audience(role) {
  return createHash('sha256')
    .update(JSON.stringify([role.user.id, role.groups.map((g) => g.id).sort()]))
    .digest('hex');
}
const icons = {
  account: '👤',
  nextcloud: '☁️',
  jellyfin: '🎬',
  ombi: '🎟️',
  netbird: '🌐',
  sonarr: '📺',
  radarr: '🎞️',
  readarr: '📚',
  lidarr: '🎧',
  bazarr: '💬',
  prowlarr: '🔍',
  qbittorrent: '⬇️',
  sabnzbd: '📥',
  'home-admin': '🛠️',
};
export function migrate(data) {
  const sources = new Map(catalog().map((s) => [s.id, s.href]));
  const sections = new Map();
  for (const tile of data.items) {
    const key = tile.id.replace(/^site-/, '');
    const name = ['account', 'nextcloud', 'jellyfin', 'ombi', 'netbird'].includes(key)
      ? 'Home'
      : tile.type === 'bookmark'
      ? 'Administration'
      : key.includes('anime')
      ? 'Anime'
      : key.includes('uhd')
      ? 'Ultra HD'
      : 'Services';
    const section = sections.get(name) ?? { name, items: [] };
    sections.set(name, section);
    const visibleToGroups = tile.groups.length ? tile.groups : ['unassigned'];
    if (['datetime', 'search', 'greeting'].includes(tile.type)) {
      (section.widgets ??= []).push({
        type: tile.type === 'datetime' ? 'clock' : tile.type === 'search' ? 'custom-search' : 'greeting',
        label: tile.title,
        visibleToGroups,
      });
      continue;
    }
    const metric = tile.type === 'metric';
    const url = metric ? sources.get(tile.value) : tile.value;
    check(url && new URL(url).protocol === 'https:', 503, 'Review legacy dashboard link');
    section.items.push({
      icon: icons[key] || icons[key.split('-')[0]] || (tile.type === 'bookmark' ? '⚙️' : '📦'),
      title: key === 'home-admin' ? 'Manage Dashy' : tile.title,
      url,
      ...(metric ? { metricSource: tile.value } : {}),
      visibleToGroups,
    });
  }
  return {
    pageInfo: { title: 'Home', description: 'Your applications and services' },
    appConfig: { theme: 'default', iconSize: 'medium', layout: 'auto', defaultOpeningMethod: 'newtab' },
    sections: [...sections.values()],
  };
}

const listed = (node, ids) =>
  node.visibleToGroups === undefined ||
  (Array.isArray(node.visibleToGroups) &&
    (!node.visibleToGroups.length || node.visibleToGroups.some((id) => ids.has(id))));
export function project(config, groups) {
  const ids = new Set(groups.map((g) => g.id));
  function filter(nodes) {
    return nodes
      .filter((x) => listed(x, ids))
      .map(({ visibleToGroups, filteredItems, ...node }) => {
        for (const k of ['items', 'widgets', 'subItems']) if (node[k]) node[k] = filter(node[k]);
        return node;
      });
  }
  const output = structuredClone(config);
  if (output.pages) output.pages = filter(output.pages);
  if (output.pageInfo?.navLinks) output.pageInfo.navLinks = filter(output.pageInfo.navLinks);
  output.sections = filter(output.sections).filter((s) => s.items?.length || s.widgets?.length);
  output.appConfig = {
    ...output.appConfig,
    disableConfiguration: true,
    preventWriteToDisk: true,
    preventLocalSave: true,
  };
  return output;
}
export function validate(config, data, subpage = false) {
  check(valid(config), 422, 'Invalid Dashy setting at ' + (valid.errors?.[0]?.instancePath ?? '/'));
  check(
    !config.appConfig?.auth &&
      !config.appConfig?.disableConfiguration &&
      !config.appConfig?.preventWriteToDisk,
    422,
    'Sign-in and editor access are managed by Keycloak'
  );
  check(!(subpage && config.pages), 422, 'Manage pages in the root dashboard');
  const known = new Set(data.Groups.map((g) => g.id));
  const paths = new Set();
  for (const p of config.pages || []) {
    const key = pageName(p.path);
    check(key !== root && !paths.has(key), 422, 'Use unique page keys');
    paths.add(key);
  }
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    for (const [k, v] of Object.entries(value)) {
      check(!['__proto__', 'constructor', 'prototype', 'filteredItems'].includes(k), 422);
      if (k === 'visibleToGroups')
        check(Array.isArray(v) && v.every((id) => known.has(id)), 422, 'Choose an existing SCIM group');
      if (k === 'metricSource')
        check(
          catalog().some((s) => s.id === v),
          422,
          'Unknown metric'
        );
      if ((k === 'url' || k === 'href') && typeof v === 'string')
        check(!/^\s*(?:javascript|data|vbscript):/i.test(v), 422);
      visit(v);
    }
  }
  visit(config);
}

// Compare both directory and page snapshots inside Valkey. A concurrent SCIM
// revocation or another editor's save invalidates the operation.
const cas =
  "for i=1,3 do if (redis.call('get',KEYS[i]) or '') ~= ARGV[i] then return 0 end end; redis.call('set',KEYS[3],ARGV[4]); return 1";
export async function page(sub, editor, path, update) {
  const name = pageName(path);
  const keys = [directoryKey, pageKey(root), pageKey(name)];
  for (let attempt = 0; attempt < 5; attempt++) {
    const raw = await db().mget(...keys);
    const data = JSON.parse(raw[0]);
    check(data, 503, 'Waiting for SCIM directory');
    const role = authorize(data, sub, editor);
    const commit = (doc) => db().eval(cas, 3, ...keys, ...raw.map((x) => x ?? ''), JSON.stringify(doc));
    if (!raw[1]) {
      if (name !== root) throw new Failure(404, 'Unknown page');
      const config = migrate(data);
      validate(config, data);
      await commit({ config, revision: 1 });
      continue;
    }
    if (name !== root) {
      const main = JSON.parse(raw[1]).config;
      const entry = (editor ? main : project(main, role.groups)).pages?.find(
        (p) => pageName(p.path) === name
      );
      check(entry, 404, 'Unknown page');
    }
    const saved = JSON.parse(raw[2]) ?? { config: { sections: [] }, revision: 0 };
    if (update) {
      check(editor && role.admin, 403);
      check(update.revision === saved.revision, 409, 'This page changed. Reload before saving.');
      validate(update.config, data, name !== root);
      const revision = saved.revision + 1;
      if (await commit({ config: update.config, revision })) return { success: true, revision };
      continue;
    }
    const config = editor ? saved.config : project(saved.config, role.groups);
    if (!editor) {
      const tiles = config.sections.flatMap((s) => s.items || []).filter((i) => i.metricSource);
      const { items } = await populate(
        { items: tiles.map((i) => ({ type: 'metric', value: i.metricSource })) },
        false
      );
      tiles.forEach((tile, i) => {
        tile.description = items[i].stats.map(([k, v]) => k + ' ' + v).join(' · ') || tile.description;
      });
    }
    return {
      config,
      revision: saved.revision,
      audience: audience(role),
      editor,
      user: role.user.userName,
      ...(editor
        ? {
            groups: data.Groups.map(({ id, displayName }) => ({ id, displayName })).sort((a, b) =>
              a.displayName.localeCompare(b.displayName)
            ),
          }
        : {}),
    };
  }
  throw new Failure(409, 'Directory changed, please retry');
}
