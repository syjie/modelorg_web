#!/usr/bin/env node
/**
 * 从 @material-symbols/svg-400（google/material-design-icons，Apache-2.0）
 * 提取 Outlined 档内联 SVG，生成 design/v2/shared/icons.js。
 * 用法：node build-icons.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PKG = join(__dirname, 'node_modules', '@material-symbols', 'svg-400', 'outlined');
const OUT = join(__dirname, '..', 'shared', 'icons.js');

const NAMES = [
  'grid_view', 'database', 'account_tree', 'component_exchange', 'person', 'logout',
  'add', 'refresh', 'search', 'arrow_back', 
  'chevron_left', 'chevron_right', 'close', 'check', 'check_circle', 'cancel',
  'arrow_drop_down', 'arrow_drop_up',
  'info', 'warning', 'error', 'progress_activity', 'edit', 'delete', 'visibility',
  'more_horiz', 'code', 'description', 'link', 'settings', 'lock', 'inbox', 'send',
  'calendar_today', 'schedule', 'article', 'view_column', 'swap_vert',
  'arrow_upward', 'arrow_downward', 'menu_open', 'cloud_upload', 'help',
  'content_copy', 'download', 'account_circle', 'keyboard_arrow_down', 'more_vert',
  'filter_list', 'sort', 'table_view', 'view_agenda', 'pending', 'fact_check',
  'category', 'dashboard', 'storage', 'menu', 'apps', 'monitor', 'widgets',
  'space_dashboard', 'inventory_2', 'star', 'bolt', 'tune', 'person_add',
  'task_alt', 'mail', 'call', 'payments', 'home', 'list_alt', 'note_add',
  'upload_file', 'attach_file', 'location_on', 'groups', 'verified', 'trending_up',
];

const icons = {};
const missing = [];
for (const name of NAMES) {
  const file = join(PKG, `${name}.svg`);
  try {
    const svg = readFileSync(file, 'utf8');
    const inner = svg.replace(/<\?xml[^>]*\?>\s*/i, '').replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/i, '');
    if (!inner.trim()) throw new Error('empty');
    icons[name] = inner.trim();
  } catch {
    missing.push(name);
  }
}

if (missing.length) {
  console.error(`missing icons: ${missing.join(', ')}`);
  process.exit(1);
}

mkdirSync(dirname(OUT), { recursive: true });
const body = `/* 由 design/v2/tools/build-icons.mjs 自动生成（勿手改）
   图标来源：@material-symbols/svg-400（google/material-design-icons，Apache-2.0）
   档位：Outlined；统一 viewBox 0 -960 960 960（24dp 网格），stroke 风格由字形自携带。 */
(function () {
  'use strict';
  const ICONS = ${JSON.stringify(icons, null, 2)};
  window.MaterialIcons = {
    icon: function (name, cls) {
      const svg = ICONS[name] || ICONS.inbox;
      return '<svg class="ms' + (cls ? ' ' + cls : '') + '" viewBox="0 -960 960 960" aria-hidden="true" focusable="false">' + svg + '</svg>';
    },
    names: Object.keys(ICONS),
  };
})();
`;
writeFileSync(OUT, body);
console.log(`generated ${OUT} (${Object.keys(icons).length} icons)`);
