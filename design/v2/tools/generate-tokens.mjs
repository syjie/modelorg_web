#!/usr/bin/env node
/**
 * ModelOrg design v2 — 用 material-color-utilities（官方 HCT 色板生成库，Apache-2.0）
 * 为 A/B/C 三套风格生成 M3 Design Token（tokens.json + tokens.css）。
 *
 * 用法：node generate-tokens.mjs
 * 输出：design/v2/{a,b,c}/tokens/tokens.{json,css}
 */
import { Hct, TonalPalette, SchemeTonalSpot, MaterialDynamicColors } from '@material/material-color-utilities';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

const VARIANTS = [
  { id: 'a', name: 'A · 沉稳工具型（冷蓝 / 深色导航 / 标准密度）', source: '#2962FF', success: '#16803C', warning: '#B26A00' },
  { id: 'b', name: 'B · 呼吸留白型（莫兰迪青绿 / 浅底 / 松弛密度）', source: '#4C8577', success: '#2E7D5B', warning: '#A36500' },
  { id: 'c', name: 'C · 紧凑工作台型（琥珀暖橙 / 高密度）', source: '#E0710B', success: '#18794E', warning: '#AD6B00' },
];

const TONES = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 99, 100];

function hex(argb) {
  return '#' + ((argb >>> 0) & 0xffffff).toString(16).padStart(6, '0').toUpperCase();
}

function paletteToTones(palette) {
  const out = {};
  TONES.forEach((t) => (out[t] = hex(palette.tone(t))));
  return out;
}

function statusSet(sourceHex) {
  // 状态色经由 HCT + TonalPalette 生成（M3 规范没有 success/warning 官方 token，
  // 此处按同套色板机制派生：base=tone40 / on=tone100 / container=tone90 / onContainer=tone10）。
  const hct = Hct.fromInt(parseInt(sourceHex.slice(1), 16) | 0xff000000);
  const pal = TonalPalette.fromHueAndChroma(hct.hue, hct.chroma);
  return {
    base: hex(pal.tone(40)),
    on: hex(pal.tone(100)),
    container: hex(pal.tone(90)),
    onContainer: hex(pal.tone(10)),
    palette: paletteToTones(pal),
  };
}

const results = VARIANTS.map((v) => {
  const source = parseInt(v.source.slice(1), 16) | 0xff000000;
  const scheme = new SchemeTonalSpot(Hct.fromInt(source), false, 0.0);
  const dyn = (fn) => hex(fn.getArgb(scheme));
  const schemeTokens = {
    primary: dyn(MaterialDynamicColors.primary),
    onPrimary: dyn(MaterialDynamicColors.onPrimary),
    primaryContainer: dyn(MaterialDynamicColors.primaryContainer),
    onPrimaryContainer: dyn(MaterialDynamicColors.onPrimaryContainer),
    inversePrimary: dyn(MaterialDynamicColors.inversePrimary),
    secondary: dyn(MaterialDynamicColors.secondary),
    onSecondary: dyn(MaterialDynamicColors.onSecondary),
    secondaryContainer: dyn(MaterialDynamicColors.secondaryContainer),
    onSecondaryContainer: dyn(MaterialDynamicColors.onSecondaryContainer),
    tertiary: dyn(MaterialDynamicColors.tertiary),
    onTertiary: dyn(MaterialDynamicColors.onTertiary),
    tertiaryContainer: dyn(MaterialDynamicColors.tertiaryContainer),
    onTertiaryContainer: dyn(MaterialDynamicColors.onTertiaryContainer),
    error: dyn(MaterialDynamicColors.error),
    onError: dyn(MaterialDynamicColors.onError),
    errorContainer: dyn(MaterialDynamicColors.errorContainer),
    onErrorContainer: dyn(MaterialDynamicColors.onErrorContainer),
    background: dyn(MaterialDynamicColors.background),
    onBackground: dyn(MaterialDynamicColors.onBackground),
    surface: dyn(MaterialDynamicColors.surface),
    surfaceDim: dyn(MaterialDynamicColors.surfaceDim),
    surfaceBright: dyn(MaterialDynamicColors.surfaceBright),
    onSurface: dyn(MaterialDynamicColors.onSurface),
    surfaceVariant: dyn(MaterialDynamicColors.surfaceVariant),
    onSurfaceVariant: dyn(MaterialDynamicColors.onSurfaceVariant),
    inverseSurface: dyn(MaterialDynamicColors.inverseSurface),
    inverseOnSurface: dyn(MaterialDynamicColors.inverseOnSurface),
    outline: dyn(MaterialDynamicColors.outline),
    outlineVariant: dyn(MaterialDynamicColors.outlineVariant),
    surfaceContainerLowest: dyn(MaterialDynamicColors.surfaceContainerLowest),
    surfaceContainerLow: dyn(MaterialDynamicColors.surfaceContainerLow),
    surfaceContainer: dyn(MaterialDynamicColors.surfaceContainer),
    surfaceContainerHigh: dyn(MaterialDynamicColors.surfaceContainerHigh),
    surfaceContainerHighest: dyn(MaterialDynamicColors.surfaceContainerHighest),
    scrim: dyn(MaterialDynamicColors.scrim),
    shadow: dyn(MaterialDynamicColors.shadow),
  };
  const success = statusSet(v.success);
  const warning = statusSet(v.warning);
  const error = {
    base: schemeTokens.error,
    on: schemeTokens.onError,
    container: schemeTokens.errorContainer,
    onContainer: schemeTokens.onErrorContainer,
  };
  return {
    id: v.id,
    name: v.name,
    source: v.source,
    successSource: v.success,
    warningSource: v.warning,
    scheme: schemeTokens,
    palettes: {
      primary: paletteToTones(scheme.primaryPalette),
      secondary: paletteToTones(scheme.secondaryPalette),
      tertiary: paletteToTones(scheme.tertiaryPalette),
      neutral: paletteToTones(scheme.neutralPalette),
      neutralVariant: paletteToTones(scheme.neutralVariantPalette),
      success: success.palette,
      warning: warning.palette,
      error: paletteToTones(TonalPalette.fromHueAndChroma(Hct.fromInt(0xffba1a1a).hue, 60)),
    },
    status: {
      success: { base: success.base, on: success.on, container: success.container, onContainer: success.onContainer },
      warning: { base: warning.base, on: warning.on, container: warning.container, onContainer: warning.onContainer },
      error,
    },
  };
});

function cssExports(r) {
  const sys = Object.entries(r.scheme)
    .map(([k, v]) => `  --md-sys-color-${k}: ${v.toLowerCase()};`)
    .join('\n');
  let pal = '';
  for (const [name, tones] of Object.entries(r.palettes)) {
    for (const [tone, v] of Object.entries(tones)) {
      pal += `  --md-ref-palette-${name}${tone}: ${v.toLowerCase()};\n`;
    }
  }
  const status = Object.entries(r.status)
    .flatMap(([name, set]) =>
      Object.entries(set).map(([k, v]) => `  --md-status-${name}-${k}: ${v.toLowerCase()};`),
    )
    .join('\n');
  return `/* ${r.name} · 由 design/v2/tools/generate-tokens.mjs 基于 material-color-utilities 生成，勿手改 */\n:root {\n${sys}\n${pal}${status}\n}\n`;
}

for (const r of results) {
  const dir = join(ROOT, r.id, 'tokens');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'tokens.json'), JSON.stringify(r, null, 2) + '\n');
  writeFileSync(join(dir, 'tokens.css'), cssExports(r));
  console.log(`generated design/v2/${r.id}/tokens/tokens.{json,css}  source=${r.source}  primary=${r.scheme.primary}`);
}
console.log('done');
