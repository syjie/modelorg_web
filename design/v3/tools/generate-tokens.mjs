#!/usr/bin/env node
/**
 * ModelOrg design v3 — 用 material-color-utilities（官方 HCT 色板生成库，Apache-2.0）
 * 以参考图取色 #FF684A（橙红）为主色源生成 M3 Design Token（tokens.json + tokens.css）。
 * 参考图里的浅蓝侧栏 / 深色 logo 块 / 桃色选中底 / 表格链接蓝同样落成 token。
 *
 * 用法：node generate-tokens.mjs
 * 输出：design/v3/tokens/tokens.{json,css}
 */
import { Hct, TonalPalette, SchemeTonalSpot, MaterialDynamicColors } from '@material/material-color-utilities';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, '..', 'tokens');

const SOURCE = '#FF684A';
const SUCCESS_SOURCE = '#16803C';
const WARNING_SOURCE = '#B26A00';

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

const source = parseInt(SOURCE.slice(1), 16) | 0xff000000;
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
  shadow: dyn(MaterialDynamicColors.shadow),
  scrim: dyn(MaterialDynamicColors.scrim),
};

const primaryPal = TonalPalette.fromInt(source);
const success = statusSet(SUCCESS_SOURCE);
const warning = statusSet(WARNING_SOURCE);

// 参考图直接取色（非 MD3 派生，逐像素采样自 /tmp/design-reference/*.png）
const referenceTokens = {
  primarySource: SOURCE,
  railBlue: '#B0DAFF',
  railBlueDeep: '#84C7F2',
  logoNavy: '#181C25',
  peachSelected: '#FFF5F0',
  peachHover: '#FEF0E8',
  tableLinkBlue: '#0C6CFF',
  pageGrey: '#EFF1F3',
};

const result = {
  id: 'v3',
  name: 'v3 · 纷享销客参考图风格（橙红 #FF684A / 浅蓝 Rail / 紧凑密度）',
  source: SOURCE,
  successSource: SUCCESS_SOURCE,
  warningSource: WARNING_SOURCE,
  reference: referenceTokens,
  scheme: schemeTokens,
  palettes: {
    primary: paletteToTones(primaryPal),
    neutral: paletteToTones(TonalPalette.fromHueAndChroma(primaryPal.hue, 4)),
    neutralVariant: paletteToTones(TonalPalette.fromHueAndChroma(primaryPal.hue, 8)),
  },
  status: { success, warning, error: statusSet(schemeTokens.error) },
};

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'tokens.json'), JSON.stringify(result, null, 2) + '\n');

const cssLines = [
  `/* ${result.name} · 由 design/v3/tools/generate-tokens.mjs 基于 material-color-utilities 生成，勿手改 */`,
  ':root {',
];
for (const [k, v] of Object.entries(schemeTokens)) {
  cssLines.push(`  --md-sys-color-${k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}: ${v.toLowerCase()};`);
}
cssLines.push(`  --md-ref-palette-primary: ${primaryPal.tone(40).toString(16)};`);
for (const [k, v] of Object.entries(referenceTokens)) {
  cssLines.push(`  --ref-${k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())}: ${v.toLowerCase()};`);
}
for (const [name, set] of Object.entries({ success, warning })) {
  for (const [k, v] of Object.entries(set)) {
    if (k === 'palette') continue;
    cssLines.push(`  --md-sys-color-${name}-${k}: ${v.toLowerCase()};`);
  }
}
const err = result.status.error;
for (const [k, v] of Object.entries(err)) {
  if (k === 'palette') continue;
  cssLines.push(`  --md-sys-color-error-${k}: ${v.toLowerCase()};`);
}
cssLines.push('}', '');
writeFileSync(join(OUT, 'tokens.css'), cssLines.join('\n'));

console.log('v3 tokens written:');
console.log('  primary        ', schemeTokens.primary);
console.log('  primaryContainer', schemeTokens.primaryContainer);
console.log('  success        ', success.base, '/ container', success.container);
console.log('  warning        ', warning.base, '/ container', warning.container);
console.log('  error          ', err.base);
console.log('  reference      ', JSON.stringify(referenceTokens));
