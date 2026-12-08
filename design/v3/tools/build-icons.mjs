#!/usr/bin/env node
/**
 * 从 @material-symbols/svg-400（google/material-design-icons，Apache-2.0）
 * 提取 Outlined 档内联 SVG，生成 design/v3/shared/icons.js。
 * 用法：node build-icons.mjs
 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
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
  'history', 'notifications', 'checklist', 'campaign', 'sell', 'handshake',
  'folder', 'folder_open', 'receipt_long', 'pets', 'biotech', 'egg',
  'science', 'event_note', 'flag', 'label', 'local_shipping', 'assignment',
  'smart_toy', 'chat', 'extension', 'tab', 'text_fields', 'numbers',
  'today', 'phone_iphone', 'image', 'mail_outline', 'percent', 'language',
  'person_search', 'pin_drop', 'calculate', 'apartment', 'badge', 'signature',
  'functions', 'date_range', 'videocam', 'event_available', 'qr_code', 'place',
  'drag_indicator', 'save', 'expand_more', 'expand_less', 'add_circle',
  'check_box', 'check_box_outline_blank', 'indeterminate_check_box',
  'radio_button_checked', 'radio_button_unchecked', 'help_outline', 'cloud_done',
  'sync', 'print', 'share', 'subject', 'view_list', 'layers', 'undo', 'redo',
  'fullscreen', 'priority_high', 'published_with_changes', 'web_asset',
  'insert_chart', 'insights', 'build', 'hub', 'schema', 'view_week',
];

const available = new Set(readdirSync(PKG).filter((f) => f.endsWith('.svg')).map((f) => f.replace('.svg', '')));
const icons = {};
const missing = [];
for (const name of NAMES) {
  if (!available.has(name)) {
    missing.push(name);
    continue;
  }
  let svg = readFileSync(join(PKG, name + '.svg'), 'utf8');
  svg = svg
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .trim();
  icons[name] = svg;
}

const body = `/* 由 design/v3/tools/build-icons.mjs 生成：Material Symbols Outlined（Apache-2.0）内联 SVG。勿手改。 */
(function () {
  'use strict';
  const ICONS = ${JSON.stringify(icons, null, 2)};
  window.MaterialIcons = {
    icon: function (name, cls) {
      const svg = ICONS[name] || ICONS.help || '';
      return '<svg class="ms' + (cls ? ' ' + cls : '') + '" viewBox="0 -960 960 960" aria-hidden="true" focusable="false">' + svg + '</svg>';
    },
    names: Object.keys(ICONS),
  };
})();
`;
writeFileSync(OUT, body);
console.log('icons written:', Object.keys(icons).length, '/ requested', NAMES.length);
if (missing.length) console.log('missing (skipped):', missing.join(', '));
