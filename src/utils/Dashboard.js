import { reactive } from 'vue';
import request from '@/utils/request';

export const dashboard = reactive({ editor: false, groups: [], user: '', revisions: {} });
const key = (path) => (path || '').replace(/^\.?\//, '');
export const configUrl = (path) => '/api/config?page=' + encodeURIComponent(key(path));
export function loadPage(data, path = '') {
  dashboard.editor = data.editor;
  dashboard.audience = data.audience;
  dashboard.groups = data.groups || [];
  dashboard.user = data.user;
  dashboard.revisions[key(path)] = data.revision;
  return data.config;
}
export async function savePage(filename, config) {
  const page = key(filename);
  const response = await request.post('/config-manager/save', {
    config,
    filename: page,
    revision: dashboard.revisions[page],
  });
  if (response.data.success) dashboard.revisions[page] = response.data.revision;
  return response;
}
